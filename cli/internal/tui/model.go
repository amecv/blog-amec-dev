package tui

import (
	"encoding/json"
	"fmt"
	"math"
	"os"
	"strings"
	"time"

	"github.com/charmbracelet/bubbles/spinner"
	"github.com/charmbracelet/bubbles/textinput"
	tea "github.com/charmbracelet/bubbletea"
	"github.com/charmbracelet/harmonica"

	"pushpin/internal/api"
	"pushpin/internal/config"
	"pushpin/internal/sys"
)

type Tab int

const (
	TabPosts Tab = iota
	TabSite
	TabTokens
)

type ModalKind int

const (
	ModalNone ModalKind = iota
	ModalSearch
	ModalNewPostChoice
	ModalDeletePost
	ModalEditSite
	ModalCreateToken
	ModalRevokeToken
	ModalHelp
)

type editKind int

const (
	editNone editKind = iota
	editNewPost
	editExistingPost
	editPostCSS
	editSiteCSS
	editSiteNav
)

const (
	animFPS            = 60
	toastDurationTicks = 210 // ~3.5s at 60 FPS
)

var postFilters = []string{"all", "published", "unlisted", "article", "note", "page"}

type postsLoadedMsg struct {
	posts []api.Post
	err   error
}

type siteLoadedMsg struct {
	site *api.Site
	err  error
}

type tokensLoadedMsg struct {
	tokens []api.APIToken
	err    error
}

type postDetailLoadedMsg struct {
	detail *api.PostDetail
	err    error
}

type opDoneMsg struct {
	status       string
	err          error
	reloadPosts  bool
	reloadSite   bool
	reloadTokens bool
	createdToken *api.CreatedToken
	copiedText   string
}

type launchEditFileMsg struct {
	kind    editKind
	slug    string
	ext     string
	content string
}

type editorFinishedMsg struct {
	kind       editKind
	targetSlug string
	tempPath   string
	before     string
	err        error
}

type animTickMsg struct{}

func tickAnimCmd() tea.Cmd {
	return tea.Tick(time.Second/animFPS, func(time.Time) tea.Msg {
		return animTickMsg{}
	})
}

type Model struct {
	cfg        *config.Config
	configPath string
	target     *config.ResolvedTarget
	client     *api.Client

	width  int
	height int

	activeTab Tab
	modal     ModalKind
	loading   bool

	posts        []api.Post
	postCursor   int
	filterIdx    int
	searchQuery  string
	selectedPost *api.PostDetail

	site      *api.Site
	tokens    []api.APIToken
	tokCursor int
	lastToken string

	statusMsg string
	errMsg    string

	// Animations
	spinner        spinner.Model
	tabSpring      harmonica.Spring
	tabPos         float64
	tabVel         float64
	tabTarget      float64
	detailSpring   harmonica.Spring
	detailProgress float64
	detailVel      float64
	toastTTL       int
	toastMaxTTL    int
	animRunning    bool

	// Modal inputs & pending state
	searchInput     textinput.Model
	tokenNameInput  textinput.Model
	siteInputs      []textinput.Model
	siteInputFocus  int
	pendingMarkdown string
}

func NewModel(cfg *config.Config, target *config.ResolvedTarget, configPath string, client *api.Client) Model {
	if client == nil {
		client = api.NewClient(target.URL, target.Token)
	}

	sp := spinner.New()
	sp.Spinner = spinner.MiniDot
	sp.Style = stylePinRed

	searchIn := textinput.New()
	searchIn.Placeholder = "Filter by title, slug, or tag..."
	searchIn.CharLimit = 100

	tokIn := textinput.New()
	tokIn.Placeholder = "e.g. entries-laptop"
	tokIn.CharLimit = 64

	titleIn := textinput.New()
	titleIn.Placeholder = "Site title"
	descIn := textinput.New()
	descIn.Placeholder = "Description"
	authorIn := textinput.New()
	authorIn.Placeholder = "Author"

	return Model{
		cfg:            cfg,
		configPath:     configPath,
		target:         target,
		client:         client,
		loading:        true,
		spinner:        sp,
		tabSpring:      harmonica.NewSpring(harmonica.FPS(animFPS), 8.5, 0.72),
		detailSpring:   harmonica.NewSpring(harmonica.FPS(animFPS), 9.0, 0.78),
		detailProgress: 0.0,
		toastMaxTTL:    toastDurationTicks,
		searchInput:    searchIn,
		tokenNameInput: tokIn,
		siteInputs:     []textinput.Model{titleIn, descIn, authorIn},
	}
}

func (m Model) Init() tea.Cmd {
	return tea.Batch(
		m.loadTabCmd(m.activeTab),
		m.spinner.Tick,
		tickAnimCmd(),
	)
}

func (m Model) needsAnimation() bool {
	if math.Abs(m.tabPos-m.tabTarget) > 0.01 || math.Abs(m.tabVel) > 0.01 {
		return true
	}
	if math.Abs(m.detailProgress-1.0) > 0.01 || math.Abs(m.detailVel) > 0.01 {
		return true
	}
	if m.toastTTL > 0 {
		return true
	}
	return false
}

func (m *Model) ensureAnimCmd() tea.Cmd {
	if m.animRunning || !m.needsAnimation() {
		return nil
	}
	m.animRunning = true
	return tickAnimCmd()
}

func (m *Model) setToast(msg string) {
	m.errMsg = ""
	m.statusMsg = msg
	m.toastTTL = toastDurationTicks
	m.toastMaxTTL = toastDurationTicks
}

func (m *Model) triggerDetailReveal() {
	m.detailProgress = 0.0
	m.detailVel = 0.0
}

func (m Model) loadTabCmd(tab Tab) tea.Cmd {
	client := m.client
	switch tab {
	case TabPosts:
		return func() tea.Msg {
			posts, err := client.ListPosts("", "")
			return postsLoadedMsg{posts: posts, err: err}
		}
	case TabSite:
		return func() tea.Msg {
			site, err := client.GetSite()
			return siteLoadedMsg{site: site, err: err}
		}
	case TabTokens:
		return func() tea.Msg {
			tokens, err := client.ListTokens()
			return tokensLoadedMsg{tokens: tokens, err: err}
		}
	default:
		return nil
	}
}

func (m Model) filteredPosts() []api.Post {
	filter := postFilters[m.filterIdx]
	q := strings.ToLower(strings.TrimSpace(m.searchQuery))
	var out []api.Post
	for _, p := range m.posts {
		switch filter {
		case "published", "unlisted":
			if p.Visibility != filter {
				continue
			}
		case "article", "note", "page":
			if p.Kind != filter {
				continue
			}
		}
		if q != "" {
			title := ""
			if p.Title != nil {
				title = *p.Title
			}
			hay := strings.ToLower(title + " " + p.Slug + " " + strings.Join(p.Tags, " ") + " " + p.Summary)
			if !strings.Contains(hay, q) {
				continue
			}
		}
		out = append(out, p)
	}
	return out
}

func (m Model) currentPost() *api.Post {
	filtered := m.filteredPosts()
	if len(filtered) == 0 || m.postCursor < 0 || m.postCursor >= len(filtered) {
		return nil
	}
	p := filtered[m.postCursor]
	return &p
}

func (m *Model) clampCursors() {
	filtered := m.filteredPosts()
	if len(filtered) == 0 {
		m.postCursor = 0
	} else if m.postCursor >= len(filtered) {
		m.postCursor = len(filtered) - 1
	} else if m.postCursor < 0 {
		m.postCursor = 0
	}

	if len(m.tokens) == 0 {
		m.tokCursor = 0
	} else if m.tokCursor >= len(m.tokens) {
		m.tokCursor = len(m.tokens) - 1
	} else if m.tokCursor < 0 {
		m.tokCursor = 0
	}
}

func (m Model) Update(msg tea.Msg) (tea.Model, tea.Cmd) {
	switch msg := msg.(type) {
	case tea.WindowSizeMsg:
		m.width = msg.Width
		m.height = msg.Height
		return m, nil

	case animTickMsg:
		m.animRunning = false
		m.tabPos, m.tabVel = m.tabSpring.Update(m.tabPos, m.tabVel, m.tabTarget)
		m.detailProgress, m.detailVel = m.detailSpring.Update(m.detailProgress, m.detailVel, 1.0)
		if m.toastTTL > 0 {
			m.toastTTL--
			if m.toastTTL == 0 {
				m.statusMsg = ""
			}
		}
		return m, m.ensureAnimCmd()

	case spinner.TickMsg:
		if !m.loading {
			return m, nil
		}
		var cmd tea.Cmd
		m.spinner, cmd = m.spinner.Update(msg)
		return m, cmd

	case postsLoadedMsg:
		m.loading = false
		if msg.err != nil {
			m.errMsg = msg.err.Error()
			return m, nil
		}
		m.errMsg = ""
		m.posts = msg.posts
		m.clampCursors()
		m.triggerDetailReveal()
		return m, m.ensureAnimCmd()

	case siteLoadedMsg:
		m.loading = false
		if msg.err != nil {
			m.errMsg = msg.err.Error()
			return m, nil
		}
		m.errMsg = ""
		m.site = msg.site
		m.triggerDetailReveal()
		return m, m.ensureAnimCmd()

	case tokensLoadedMsg:
		m.loading = false
		if msg.err != nil {
			m.errMsg = msg.err.Error()
			return m, nil
		}
		m.errMsg = ""
		m.tokens = msg.tokens
		m.clampCursors()
		return m, nil

	case postDetailLoadedMsg:
		m.loading = false
		if msg.err != nil {
			m.errMsg = msg.err.Error()
			return m, nil
		}
		m.selectedPost = msg.detail
		m.triggerDetailReveal()
		return m, m.ensureAnimCmd()

	case opDoneMsg:
		m.loading = false
		if msg.err != nil {
			m.errMsg = msg.err.Error()
			return m, nil
		}
		m.setToast(msg.status)
		if msg.createdToken != nil {
			m.lastToken = msg.createdToken.Token
		}
		if msg.copiedText != "" {
			if tool, err := sys.CopyToClipboard(msg.copiedText); err == nil {
				m.setToast(msg.status + fmt.Sprintf(" (copied via %s)", tool))
			}
		}
		var cmds []tea.Cmd
		if msg.reloadPosts {
			m.loading = true
			cmds = append(cmds, m.loadTabCmd(TabPosts))
		}
		if msg.reloadSite {
			m.loading = true
			cmds = append(cmds, m.loadTabCmd(TabSite))
		}
		if msg.reloadTokens {
			m.loading = true
			cmds = append(cmds, m.loadTabCmd(TabTokens))
		}
		if m.loading {
			cmds = append(cmds, m.spinner.Tick)
		}
		if animCmd := m.ensureAnimCmd(); animCmd != nil {
			cmds = append(cmds, animCmd)
		}
		return m, tea.Batch(cmds...)

	case launchEditFileMsg:
		return m.launchEditor(msg.kind, msg.slug, msg.ext, msg.content)

	case editorFinishedMsg:
		return m.handleEditorFinished(msg)

	case tea.KeyMsg:
		if m.modal != ModalNone {
			return m.updateModal(msg)
		}
		return m.updateNormal(msg)
	}
	return m, nil
}

func (m Model) updateNormal(msg tea.KeyMsg) (tea.Model, tea.Cmd) {
	switch msg.String() {
	case "q", "ctrl+c":
		return m, tea.Quit
	case "?":
		m.modal = ModalHelp
		return m, nil
	case "1":
		return m.switchTab(TabPosts)
	case "2":
		return m.switchTab(TabSite)
	case "3":
		return m.switchTab(TabTokens)
	case "tab":
		return m.switchTab(Tab((int(m.activeTab) + 1) % 3))
	case "shift+tab":
		return m.switchTab(Tab((int(m.activeTab) + 2) % 3))
	case "r":
		m.loading = true
		m.setToast("Refreshing…")
		return m, tea.Batch(m.loadTabCmd(m.activeTab), m.spinner.Tick, m.ensureAnimCmd())
	case "p":
		return m.cycleProfile()
	}

	switch m.activeTab {
	case TabPosts:
		return m.updatePostsKeys(msg)
	case TabSite:
		return m.updateSiteKeys(msg)
	case TabTokens:
		return m.updateTokensKeys(msg)
	}
	return m, nil
}

func (m Model) switchTab(next Tab) (tea.Model, tea.Cmd) {
	m.activeTab = next
	m.tabTarget = float64(next)
	m.triggerDetailReveal()
	m.loading = true
	m.errMsg = ""
	return m, tea.Batch(m.loadTabCmd(next), m.spinner.Tick, m.ensureAnimCmd())
}

func (m Model) cycleProfile() (tea.Model, tea.Cmd) {
	names := config.ListProfiles(m.cfg)
	if len(names) <= 1 {
		m.setToast("Only one profile configured (`pushpin profile add ...`)")
		return m, m.ensureAnimCmd()
	}
	idx := 0
	for i, n := range names {
		if n == m.target.Name {
			idx = i
			break
		}
	}
	nextName := names[(idx+1)%len(names)]
	resolved, err := config.ResolveTarget(m.cfg, config.OverrideOptions{Profile: nextName})
	if err != nil {
		m.errMsg = err.Error()
		return m, nil
	}
	m.target = resolved
	m.client = api.NewClient(resolved.URL, resolved.Token)
	m.posts = nil
	m.site = nil
	m.tokens = nil
	m.selectedPost = nil
	m.lastToken = ""
	m.postCursor = 0
	m.tokCursor = 0
	m.loading = true
	m.setToast(fmt.Sprintf("Switched to %q (%s)", resolved.Name, resolved.URL))
	return m, tea.Batch(m.loadTabCmd(m.activeTab), m.spinner.Tick, m.ensureAnimCmd())
}

func (m Model) updatePostsKeys(msg tea.KeyMsg) (tea.Model, tea.Cmd) {
	switch msg.String() {
	case "j", "down":
		filtered := m.filteredPosts()
		if m.postCursor < len(filtered)-1 {
			m.postCursor++
			m.triggerDetailReveal()
			return m, m.ensureAnimCmd()
		}
		return m, nil
	case "k", "up":
		if m.postCursor > 0 {
			m.postCursor--
			m.triggerDetailReveal()
			return m, m.ensureAnimCmd()
		}
		return m, nil
	case "f":
		m.filterIdx = (m.filterIdx + 1) % len(postFilters)
		m.clampCursors()
		m.triggerDetailReveal()
		m.setToast(fmt.Sprintf("Filter: %s", postFilters[m.filterIdx]))
		return m, m.ensureAnimCmd()
	case "/":
		m.modal = ModalSearch
		m.searchInput.SetValue(m.searchQuery)
		m.searchInput.Focus()
		return m, textinput.Blink
	case "enter":
		cur := m.currentPost()
		if cur == nil {
			return m, nil
		}
		slug := cur.Slug
		client := m.client
		m.loading = true
		return m, tea.Batch(
			func() tea.Msg {
				detail, err := client.GetPost(slug)
				return postDetailLoadedMsg{detail: detail, err: err}
			},
			m.spinner.Tick,
		)
	case "n":
		return m.launchEditor(editNewPost, "", ".md", "# \n\n")
	case "e":
		cur := m.currentPost()
		if cur == nil {
			return m, nil
		}
		slug := cur.Slug
		client := m.client
		m.loading = true
		return m, tea.Batch(
			func() tea.Msg {
				detail, err := client.GetPost(slug)
				if err != nil {
					return opDoneMsg{err: err}
				}
				return launchEditFileMsg{kind: editExistingPost, slug: slug, ext: ".md", content: detail.Markdown}
			},
			m.spinner.Tick,
		)
	case "x":
		cur := m.currentPost()
		if cur == nil {
			return m, nil
		}
		slug := cur.Slug
		client := m.client
		m.loading = true
		return m, tea.Batch(
			func() tea.Msg {
				css, err := client.GetPostCSS(slug)
				if err != nil {
					return opDoneMsg{err: err}
				}
				return launchEditFileMsg{kind: editPostCSS, slug: slug, ext: ".css", content: css}
			},
			m.spinner.Tick,
		)
	case "v":
		cur := m.currentPost()
		if cur == nil {
			return m, nil
		}
		nextVis := "unlisted"
		if cur.Visibility == "unlisted" {
			nextVis = "published"
		}
		slug := cur.Slug
		client := m.client
		m.loading = true
		return m, tea.Batch(
			func() tea.Msg {
				_, err := client.PatchPost(slug, api.PostPatch{Visibility: &nextVis})
				if err != nil {
					return opDoneMsg{err: err}
				}
				return opDoneMsg{
					status:      fmt.Sprintf("Set %q → %s", slug, nextVis),
					reloadPosts: true,
				}
			},
			m.spinner.Tick,
		)
	case "c":
		cur := m.currentPost()
		if cur == nil {
			return m, nil
		}
		targetURL := postTargetURL(*cur)
		tool, err := sys.CopyToClipboard(targetURL)
		if err != nil {
			m.errMsg = err.Error()
			return m, nil
		}
		m.setToast(fmt.Sprintf("Copied %s via %s", targetURL, tool))
		return m, m.ensureAnimCmd()
	case "o":
		cur := m.currentPost()
		if cur == nil {
			return m, nil
		}
		targetURL := postTargetURL(*cur)
		if err := sys.OpenInBrowser(targetURL); err != nil {
			m.errMsg = err.Error()
			return m, nil
		}
		m.setToast(fmt.Sprintf("Opened %s", targetURL))
		return m, m.ensureAnimCmd()
	case "d":
		if m.currentPost() != nil {
			m.modal = ModalDeletePost
		}
		return m, nil
	}
	return m, nil
}

func (m Model) updateSiteKeys(msg tea.KeyMsg) (tea.Model, tea.Cmd) {
	switch msg.String() {
	case "e":
		if m.site == nil {
			return m, nil
		}
		m.siteInputs[0].SetValue(m.site.Title)
		m.siteInputs[1].SetValue(m.site.Description)
		m.siteInputs[2].SetValue(m.site.Author)
		m.siteInputFocus = 0
		for i := range m.siteInputs {
			m.siteInputs[i].Blur()
		}
		m.siteInputs[0].Focus()
		m.modal = ModalEditSite
		return m, textinput.Blink
	case "c":
		client := m.client
		m.loading = true
		return m, tea.Batch(
			func() tea.Msg {
				css, err := client.GetSiteCSS()
				if err != nil {
					return opDoneMsg{err: err}
				}
				return launchEditFileMsg{kind: editSiteCSS, ext: ".css", content: css}
			},
			m.spinner.Tick,
		)
	case "n":
		if m.site == nil {
			return m, nil
		}
		raw, _ := json.MarshalIndent(m.site.Nav, "", "  ")
		return m.launchEditor(editSiteNav, "", ".json", string(raw)+"\n")
	}
	return m, nil
}

func (m Model) updateTokensKeys(msg tea.KeyMsg) (tea.Model, tea.Cmd) {
	switch msg.String() {
	case "j", "down":
		if m.tokCursor < len(m.tokens)-1 {
			m.tokCursor++
		}
		return m, nil
	case "k", "up":
		if m.tokCursor > 0 {
			m.tokCursor--
		}
		return m, nil
	case "n":
		m.tokenNameInput.SetValue("")
		m.tokenNameInput.Focus()
		m.modal = ModalCreateToken
		return m, textinput.Blink
	case "c":
		if m.lastToken == "" {
			m.setToast("No newly minted token to copy (shown once on creation)")
			return m, m.ensureAnimCmd()
		}
		if tool, err := sys.CopyToClipboard(m.lastToken); err != nil {
			m.errMsg = err.Error()
			return m, nil
		} else {
			m.setToast(fmt.Sprintf("Copied token via %s", tool))
			return m, m.ensureAnimCmd()
		}
	case "d":
		if len(m.tokens) > 0 && m.tokCursor < len(m.tokens) && m.tokens[m.tokCursor].RevokedAt == nil {
			m.modal = ModalRevokeToken
		}
		return m, nil
	}
	return m, nil
}

func (m Model) launchEditor(kind editKind, slug, ext, content string) (tea.Model, tea.Cmd) {
	tmp, err := os.CreateTemp("", "pushpin-*"+ext)
	if err != nil {
		m.loading = false
		m.errMsg = err.Error()
		return m, nil
	}
	tempPath := tmp.Name()
	if _, err := tmp.WriteString(content); err != nil {
		tmp.Close()
		os.Remove(tempPath)
		m.loading = false
		m.errMsg = err.Error()
		return m, nil
	}
	tmp.Close()

	m.loading = false
	cmd := sys.EditorCommand(tempPath)
	return m, tea.ExecProcess(cmd, func(err error) tea.Msg {
		return editorFinishedMsg{
			kind:       kind,
			targetSlug: slug,
			tempPath:   tempPath,
			before:     content,
			err:        err,
		}
	})
}

func (m Model) handleEditorFinished(msg editorFinishedMsg) (tea.Model, tea.Cmd) {
	defer os.Remove(msg.tempPath)
	if msg.err != nil {
		m.errMsg = fmt.Sprintf("Editor failed: %v", msg.err)
		return m, nil
	}
	afterBytes, err := os.ReadFile(msg.tempPath)
	if err != nil {
		m.errMsg = err.Error()
		return m, nil
	}
	after := string(afterBytes)

	switch msg.kind {
	case editNewPost:
		trimmed := strings.TrimSpace(after)
		if trimmed == "" || trimmed == "#" {
			m.setToast("New post cancelled (empty)")
			return m, m.ensureAnimCmd()
		}
		m.pendingMarkdown = after
		m.modal = ModalNewPostChoice
		return m, nil

	case editExistingPost:
		if after == msg.before {
			m.setToast("No changes made")
			return m, m.ensureAnimCmd()
		}
		slug := msg.targetSlug
		client := m.client
		m.loading = true
		return m, tea.Batch(
			func() tea.Msg {
				updated, err := client.UpdatePost(slug, after, api.PublishOptions{}, nil)
				if err != nil {
					return opDoneMsg{err: err}
				}
				return opDoneMsg{
					status:      fmt.Sprintf("Updated %q", updated.Slug),
					reloadPosts: true,
				}
			},
			m.spinner.Tick,
		)

	case editPostCSS:
		if after == msg.before {
			m.setToast("No changes made")
			return m, m.ensureAnimCmd()
		}
		slug := msg.targetSlug
		client := m.client
		m.loading = true
		return m, tea.Batch(
			func() tea.Msg {
				if err := client.PutPostCSS(slug, after); err != nil {
					return opDoneMsg{err: err}
				}
				return opDoneMsg{status: fmt.Sprintf("Updated CSS for %q", slug)}
			},
			m.spinner.Tick,
		)

	case editSiteCSS:
		if after == msg.before {
			m.setToast("No changes made")
			return m, m.ensureAnimCmd()
		}
		client := m.client
		m.loading = true
		return m, tea.Batch(
			func() tea.Msg {
				if err := client.PutSiteCSS(after); err != nil {
					return opDoneMsg{err: err}
				}
				return opDoneMsg{status: "Updated site custom CSS", reloadSite: true}
			},
			m.spinner.Tick,
		)

	case editSiteNav:
		if after == msg.before {
			m.setToast("No changes made")
			return m, m.ensureAnimCmd()
		}
		var nav []api.NavItem
		if err := json.Unmarshal([]byte(after), &nav); err != nil {
			m.errMsg = fmt.Sprintf("Invalid nav JSON: %v", err)
			return m, nil
		}
		client := m.client
		m.loading = true
		return m, tea.Batch(
			func() tea.Msg {
				if _, err := client.PatchSite(api.SitePatch{Nav: &nav}); err != nil {
					return opDoneMsg{err: err}
				}
				return opDoneMsg{status: "Updated site navigation", reloadSite: true}
			},
			m.spinner.Tick,
		)
	}
	return m, nil
}

func (m Model) updateModal(msg tea.KeyMsg) (tea.Model, tea.Cmd) {
	switch m.modal {
	case ModalHelp:
		switch msg.String() {
		case "esc", "?", "q", "enter":
			m.modal = ModalNone
		}
		return m, nil

	case ModalSearch:
		switch msg.String() {
		case "enter", "esc":
			m.modal = ModalNone
			m.searchInput.Blur()
			return m, nil
		}
		var cmd tea.Cmd
		m.searchInput, cmd = m.searchInput.Update(msg)
		m.searchQuery = m.searchInput.Value()
		m.clampCursors()
		m.triggerDetailReveal()
		return m, tea.Batch(cmd, m.ensureAnimCmd())

	case ModalNewPostChoice:
		switch msg.String() {
		case "esc", "c", "q":
			m.modal = ModalNone
			m.pendingMarkdown = ""
			m.setToast("New post cancelled")
			return m, m.ensureAnimCmd()
		case "p", "u":
			unlisted := msg.String() == "u"
			md := m.pendingMarkdown
			m.pendingMarkdown = ""
			m.modal = ModalNone
			m.loading = true
			client := m.client
			return m, tea.Batch(
				func() tea.Msg {
					created, err := client.CreatePost(md, api.PublishOptions{Unlisted: &unlisted}, nil)
					if err != nil {
						return opDoneMsg{err: err}
					}
					return opDoneMsg{
						status:      fmt.Sprintf("Created %s (%s)", created.Slug, created.Visibility),
						reloadPosts: true,
						copiedText:  postTargetURL(created.Post),
					}
				},
				m.spinner.Tick,
			)
		}
		return m, nil

	case ModalDeletePost:
		cur := m.currentPost()
		switch msg.String() {
		case "y", "Y":
			m.modal = ModalNone
			if cur == nil {
				return m, nil
			}
			slug := cur.Slug
			client := m.client
			m.loading = true
			return m, tea.Batch(
				func() tea.Msg {
					if err := client.DeletePost(slug); err != nil {
						return opDoneMsg{err: err}
					}
					return opDoneMsg{
						status:      fmt.Sprintf("Deleted %q", slug),
						reloadPosts: true,
					}
				},
				m.spinner.Tick,
			)
		case "n", "N", "esc", "q":
			m.modal = ModalNone
		}
		return m, nil

	case ModalEditSite:
		switch msg.String() {
		case "esc":
			m.modal = ModalNone
			return m, nil
		case "tab", "down":
			m.siteInputs[m.siteInputFocus].Blur()
			m.siteInputFocus = (m.siteInputFocus + 1) % len(m.siteInputs)
			m.siteInputs[m.siteInputFocus].Focus()
			return m, textinput.Blink
		case "shift+tab", "up":
			m.siteInputs[m.siteInputFocus].Blur()
			m.siteInputFocus = (m.siteInputFocus + len(m.siteInputs) - 1) % len(m.siteInputs)
			m.siteInputs[m.siteInputFocus].Focus()
			return m, textinput.Blink
		case "enter":
			title := m.siteInputs[0].Value()
			desc := m.siteInputs[1].Value()
			author := m.siteInputs[2].Value()
			m.modal = ModalNone
			m.loading = true
			client := m.client
			return m, tea.Batch(
				func() tea.Msg {
					if _, err := client.PatchSite(api.SitePatch{
						Title:       &title,
						Description: &desc,
						Author:      &author,
					}); err != nil {
						return opDoneMsg{err: err}
					}
					return opDoneMsg{status: "Updated site settings", reloadSite: true}
				},
				m.spinner.Tick,
			)
		}
		var cmd tea.Cmd
		m.siteInputs[m.siteInputFocus], cmd = m.siteInputs[m.siteInputFocus].Update(msg)
		return m, cmd

	case ModalCreateToken:
		switch msg.String() {
		case "esc":
			m.modal = ModalNone
			m.tokenNameInput.Blur()
			return m, nil
		case "enter":
			name := strings.TrimSpace(m.tokenNameInput.Value())
			if name == "" {
				m.errMsg = "Token name cannot be empty"
				return m, nil
			}
			m.modal = ModalNone
			m.tokenNameInput.Blur()
			m.loading = true
			client := m.client
			return m, tea.Batch(
				func() tea.Msg {
					created, err := client.CreateToken(name)
					if err != nil {
						return opDoneMsg{err: err}
					}
					return opDoneMsg{
						status:       fmt.Sprintf("Created token %q", created.Name),
						reloadTokens: true,
						createdToken: created,
						copiedText:   created.Token,
					}
				},
				m.spinner.Tick,
			)
		}
		var cmd tea.Cmd
		m.tokenNameInput, cmd = m.tokenNameInput.Update(msg)
		return m, cmd

	case ModalRevokeToken:
		switch msg.String() {
		case "y", "Y":
			m.modal = ModalNone
			if m.tokCursor < 0 || m.tokCursor >= len(m.tokens) {
				return m, nil
			}
			tok := m.tokens[m.tokCursor]
			client := m.client
			m.loading = true
			return m, tea.Batch(
				func() tea.Msg {
					if err := client.RevokeToken(tok.ID); err != nil {
						return opDoneMsg{err: err}
					}
					return opDoneMsg{
						status:       fmt.Sprintf("Revoked token %q", tok.Name),
						reloadTokens: true,
					}
				},
				m.spinner.Tick,
			)
		case "n", "N", "esc", "q":
			m.modal = ModalNone
		}
		return m, nil
	}
	return m, nil
}

func postTargetURL(p api.Post) string {
	if p.Visibility == "published" && p.URL != nil && *p.URL != "" {
		return *p.URL
	}
	return p.UnlistedURL
}
