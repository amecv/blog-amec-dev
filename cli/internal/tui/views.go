package tui

import (
	"fmt"
	"math"
	"strings"

	"github.com/charmbracelet/lipgloss"

	"pushpin/internal/api"
)

func (m Model) View() string {
	w := m.width
	if w <= 0 {
		w = 104
	}
	h := m.height
	if h <= 0 {
		h = 30
	}

	header := m.renderHeader(w)
	footer := lipgloss.NewStyle().Width(w).Render(m.renderFooter())

	var bottomParts []string
	if toast := m.renderToast(w); toast != "" {
		bottomParts = append(bottomParts, toast)
	}
	bottomParts = append(bottomParts, footer)
	bottom := strings.Join(bottomParts, "\n")

	bodyH := max(h-lipgloss.Height(header)-lipgloss.Height(bottom), 1)

	if m.modal != ModalNone {
		modalBox := m.renderModal(w)
		centered := lipgloss.Place(w, bodyH, lipgloss.Center, lipgloss.Center, modalBox)
		return header + "\n" + centered + "\n" + bottom
	}

	var body string
	switch m.activeTab {
	case TabPosts:
		body = m.renderPostsTab(w, bodyH)
	case TabSite:
		body = m.renderSiteTab(w)
	case TabTokens:
		body = m.renderTokensTab(w)
	}

	bodyBox := lipgloss.NewStyle().Width(w).Height(bodyH).MaxHeight(bodyH).Render(body)
	return header + "\n" + bodyBox + "\n" + bottom
}

func (m Model) renderHeader(width int) string {
	brand := "📌 " + styleTitle.Render("pushpin")
	if m.loading {
		brand += "  " + m.spinner.View() + styleMuted.Render("syncing")
	}

	profileBadge := styleProfileBadge.Render(styleEmerald.Render("●") + " " + m.target.Name + " · " + m.target.URL)

	var countBadge string
	if len(m.posts) > 0 {
		pubCount := 0
		unlistedCount := 0
		for _, p := range m.posts {
			if p.Visibility == "published" {
				pubCount++
			} else {
				unlistedCount++
			}
		}
		countBadge = styleCountBadge.Render(fmt.Sprintf("%d posts · %d pub · %d unlisted", len(m.posts), pubCount, unlistedCount))
	}

	right := profileBadge
	if countBadge != "" && width >= 92 {
		right = countBadge + "  " + styleMuted.Render("│") + "  " + profileBadge
	}

	leftW := lipgloss.Width(brand)
	rightW := lipgloss.Width(right)
	gap := max(width-leftW-rightW-1, 2)
	topLine := brand + strings.Repeat(" ", gap) + right

	// Tab labels + Harmonica spring-gliding underline bar
	labels := []string{"1 Posts", "2 Site & CSS", "3 Tokens"}
	slotWidth := 16
	tabRowParts := make([]string, 0, len(labels))
	for i, lbl := range labels {
		style := styleTabInactive
		if Tab(i) == m.activeTab {
			style = styleTabActive
		}
		cell := style.Width(slotWidth).Align(lipgloss.Center).Render(lbl)
		tabRowParts = append(tabRowParts, cell)
	}
	tabRow := strings.Join(tabRowParts, "")

	totalBarW := slotWidth * len(labels)
	barW := slotWidth - 4
	offset := int(math.Round(m.tabPos*float64(slotWidth))) + 2
	if offset < 0 {
		offset = 0
	}
	if offset+barW > totalBarW {
		offset = totalBarW - barW
	}
	leftTrack := styleMuted.Render(strings.Repeat("─", offset))
	activeBar := stylePinRed.Bold(true).Render(strings.Repeat("━", barW))
	rightTrack := styleMuted.Render(strings.Repeat("─", max(width-offset-barW, 0)))
	underlineRow := leftTrack + activeBar + rightTrack

	return topLine + "\n" + tabRow + "\n" + underlineRow
}

func (m Model) renderPostsTab(width, bodyH int) string {
	// Filter pills bar
	pills := make([]string, 0, len(postFilters))
	for i, f := range postFilters {
		if i == m.filterIdx {
			pills = append(pills, styleFilterActive.Render(f))
		} else {
			pills = append(pills, styleFilterInactive.Render(f))
		}
	}
	filterBar := strings.Join(pills, " ")
	if m.searchQuery != "" {
		filterBar += "  " + styleTagPill.Render(fmt.Sprintf("search: %q", m.searchQuery))
	}

	filtered := m.filteredPosts()
	if len(filtered) == 0 {
		emptyBox := stylePane.Width(max(width-2, 40)).Padding(1, 2).Render(
			styleMuted.Render("No matching posts.\nPress ") + styleKeycap.Render("n") + styleMuted.Render(" to write a new post in $EDITOR, or ") + styleKeycap.Render("f") + styleMuted.Render(" to change filter."),
		)
		return filterBar + "\n" + emptyBox
	}

	maxRows := max(bodyH-5, 4)
	start := 0
	if m.postCursor >= maxRows {
		start = m.postCursor - maxRows + 1
	}
	end := min(len(filtered), start+maxRows)

	listWidth := width - 4
	if width >= 96 {
		listWidth = (width - 6) * 50 / 100
	}
	innerListW := max(listWidth-4, 24)

	var listLines []string
	listLines = append(listLines, styleMuted.Render(fmt.Sprintf("Posts (%d/%d) · showing %d–%d", m.postCursor+1, len(filtered), start+1, end)))
	for i := start; i < end; i++ {
		p := filtered[i]
		dot := styleEmerald.Render("●")
		if p.Visibility == "unlisted" {
			dot = styleAmber.Render("○")
		}
		kind := renderKindPill(p.Kind)
		name := p.Slug
		if p.Title != nil && *p.Title != "" {
			name = *p.Title
		}
		meta := fmt.Sprintf("%3dv %s", p.Views, shortDate(p.PublishedAt))
		titleBudget := max(innerListW-len(meta)-13, 12)
		titleStr := truncate(name, titleBudget)

		leftPart := fmt.Sprintf("%s %s %s", dot, kind, titleStr)
		pad := max(innerListW-lipgloss.Width(leftPart)-len(meta)-2, 1)
		rowBody := leftPart + strings.Repeat(" ", pad) + styleMuted.Render(meta)

		if i == m.postCursor {
			marker := stylePinRed.Bold(true).Render("▎")
			listLines = append(listLines, styleSelectedRow.Width(innerListW).Render(marker+" "+rowBody))
		} else {
			listLines = append(listLines, "  "+rowBody)
		}
	}
	listContent := strings.Join(listLines, "\n")

	cur := m.currentPost()
	detailContent := m.renderPostDetail(cur, max(width-listWidth-10, 32))

	if width >= 96 {
		rightW := (width - 6) - listWidth
		leftPane := stylePane.Width(listWidth).Render(listContent)
		detailStyle := stylePane
		if m.detailProgress > 0.35 {
			detailStyle = stylePaneAccent
		}
		rightPane := detailStyle.Width(rightW).Render(detailContent)
		return filterBar + "\n" + lipgloss.JoinHorizontal(lipgloss.Top, leftPane, " ", rightPane)
	}

	return filterBar + "\n" + stylePane.Width(max(width-4, 32)).Render(listContent) + "\n" + stylePaneAccent.Width(max(width-4, 32)).Render(detailContent)
}

func (m Model) renderPostDetail(p *api.Post, innerWidth int) string {
	if p == nil {
		return styleMuted.Render("No post selected.")
	}
	var lines []string
	title := "(untitled note)"
	if p.Title != nil && *p.Title != "" {
		title = *p.Title
	}

	// Reveal progress indicator (spring-animated 0 -> 1 on cursor/tab change)
	revealPct := m.detailProgress
	if revealPct > 1 {
		revealPct = 1
	}

	lines = append(lines, styleTitle.Render(truncate(title, max(innerWidth, 24))))
	lines = append(lines, renderStatusBadge(p.Visibility)+"  "+renderKindPill(p.Kind)+"  "+styleMuted.Render(fmt.Sprintf("%d views", p.Views)))
	lines = append(lines, "")
	lines = append(lines, styleMuted.Render("Slug: ")+"/"+p.Slug)
	lines = append(lines, styleMuted.Render("Date: ")+shortDate(p.PublishedAt))
	if len(p.Tags) > 0 {
		lines = append(lines, renderTagPills(p.Tags))
	}
	if p.Summary != "" {
		lines = append(lines, "")
		lines = append(lines, styleMuted.Render(p.Summary))
	}
	lines = append(lines, "")
	lines = append(lines, styleURLBox.Render(postTargetURL(*p)))

	if m.selectedPost != nil && m.selectedPost.ID == p.ID {
		lines = append(lines, "")
		lines = append(lines, styleMuted.Render("── Markdown preview ──"))
		lines = append(lines, tintMarkdownPreview(m.selectedPost.Markdown, 10))
	} else {
		lines = append(lines, "")
		lines = append(lines, styleMuted.Render("Press ")+styleKeycap.Render("Enter")+styleMuted.Render(" to preview Markdown · ")+styleKeycap.Render("e")+styleMuted.Render(" to edit"))
	}

	// Animate progressive line reveal smoothly during spring transition
	if revealPct < 0.92 && len(lines) > 3 {
		visible := max(int(math.Ceil(float64(len(lines))*math.Max(revealPct, 0.25))), 3)
		if visible < len(lines) {
			lines = lines[:visible]
		}
	}

	return strings.Join(lines, "\n")
}

func (m Model) renderSiteTab(width int) string {
	if m.site == nil {
		return stylePane.Width(max(width-4, 40)).Render(styleMuted.Render("Loading site settings…"))
	}
	navText, _ := jsonPrettyNav(m.site.Nav)
	cssLines := 0
	if strings.TrimSpace(m.site.CustomCSS) != "" {
		cssLines = len(strings.Split(strings.TrimRight(m.site.CustomCSS, "\n"), "\n"))
	}

	infoLines := []string{
		styleTitle.Render("Site Metadata"),
		"",
		styleMuted.Render("Title:       ") + m.site.Title,
		styleMuted.Render("Description: ") + fallbackDash(m.site.Description),
		styleMuted.Render("Author:      ") + fallbackDash(m.site.Author),
		"",
		styleTitle.Render("Navigation"),
		navText,
	}
	cssPanel := []string{
		styleTitle.Render("Site Custom CSS") + "  " + styleMuted.Render(fmt.Sprintf("%d bytes · %d lines", len(m.site.CustomCSS), cssLines)),
		"",
		tintCSSPreview(m.site.CustomCSS, 14),
	}

	if width >= 96 {
		leftW := (width - 6) * 45 / 100
		rightW := (width - 6) - leftW
		return lipgloss.JoinHorizontal(
			lipgloss.Top,
			stylePane.Width(leftW).Render(strings.Join(infoLines, "\n")),
			" ",
			stylePaneAccent.Width(rightW).Render(strings.Join(cssPanel, "\n")),
		)
	}

	return stylePane.Width(max(width-4, 40)).Render(strings.Join(infoLines, "\n")) + "\n" +
		stylePaneAccent.Width(max(width-4, 40)).Render(strings.Join(cssPanel, "\n"))
}

func (m Model) renderTokensTab(width int) string {
	var b strings.Builder
	if m.lastToken != "" {
		b.WriteString(styleBanner.Width(max(width-4, 44)).Render(
			styleEmerald.Bold(true).Render("✓ New API Token (shown once, copied to clipboard):") + "\n" + m.lastToken,
		))
		b.WriteString("\n")
	}

	if len(m.tokens) == 0 {
		b.WriteString(stylePane.Width(max(width-4, 40)).Render(
			styleMuted.Render("No API tokens yet. Press ") + styleKeycap.Render("n") + styleMuted.Render(" to create one."),
		))
		return b.String()
	}

	innerW := max(width-8, 36)
	var rows []string
	rows = append(rows, styleMuted.Render(fmt.Sprintf("%-20s  %-12s  %-10s  %-10s  %s", "NAME", "PREFIX", "STATUS", "CREATED", "LAST USED")))
	for i, tok := range m.tokens {
		status := styleEmerald.Render("● active  ")
		if tok.RevokedAt != nil {
			status = styleRed.Render("○ revoked ")
		}
		lastUsed := "never"
		if tok.LastUsedAt != nil {
			lastUsed = shortDate(*tok.LastUsedAt)
		}
		line := fmt.Sprintf("%-20s  %-12s  %s  %-10s  %s",
			truncate(tok.Name, 20), tok.Prefix+"…", status, shortDate(tok.CreatedAt), lastUsed)
		if i == m.tokCursor {
			rows = append(rows, styleSelectedRow.Width(innerW).Render(stylePinRed.Bold(true).Render("▎")+" "+line))
		} else {
			rows = append(rows, "  "+line)
		}
	}
	b.WriteString(stylePane.Width(max(width-4, 40)).Render(strings.Join(rows, "\n")))
	return b.String()
}

func (m Model) renderModal(width int) string {
	boxW := min(max(width-12, 46), 76)
	switch m.modal {
	case ModalSearch:
		return styleModal.Width(boxW).Render(
			styleTitle.Render("Search Posts") + "\n\n" + m.searchInput.View() + "\n\n" +
				renderKeyHint("Enter/Esc", "close"),
		)

	case ModalNewPostChoice:
		return styleModal.Width(boxW).Render(
			styleTitle.Render("Publish New Post?") + "\n\n" +
				renderKeyHint("p", "Publish publicly") + "\n" +
				renderKeyHint("u", "Save as unlisted preview (/u/<token>)") + "\n" +
				renderKeyHint("Esc", "Cancel"),
		)

	case ModalDeletePost:
		cur := m.currentPost()
		slug := ""
		if cur != nil {
			slug = cur.Slug
		}
		return styleModal.Width(boxW).Render(
			styleRed.Bold(true).Render(fmt.Sprintf("Delete post %q?", slug)) + "\n\n" +
				styleMuted.Render("Removes the post and any unreferenced media from R2.") + "\n\n" +
				renderKeyHint("y", "Yes, delete") + "   " + renderKeyHint("N", "Cancel"),
		)

	case ModalEditSite:
		labels := []string{"Title", "Description", "Author"}
		var lines []string
		lines = append(lines, styleTitle.Render("Edit Site Settings"), "")
		for i, lbl := range labels {
			lines = append(lines, styleMuted.Render(lbl+":"))
			lines = append(lines, m.siteInputs[i].View())
		}
		lines = append(lines, "", renderKeyHint("Tab", "next field")+"  "+renderKeyHint("Enter", "save")+"  "+renderKeyHint("Esc", "cancel"))
		return styleModal.Width(boxW).Render(strings.Join(lines, "\n"))

	case ModalCreateToken:
		return styleModal.Width(boxW).Render(
			styleTitle.Render("Create API Token") + "\n\n" +
				styleMuted.Render("Name:") + "\n" + m.tokenNameInput.View() + "\n\n" +
				renderKeyHint("Enter", "create") + "  " + renderKeyHint("Esc", "cancel"),
		)

	case ModalRevokeToken:
		name := ""
		if m.tokCursor >= 0 && m.tokCursor < len(m.tokens) {
			name = m.tokens[m.tokCursor].Name
		}
		return styleModal.Width(boxW).Render(
			styleRed.Bold(true).Render(fmt.Sprintf("Revoke token %q?", name)) + "\n\n" +
				styleMuted.Render("Clients using this token will immediately lose access.") + "\n\n" +
				renderKeyHint("y", "Yes, revoke") + "   " + renderKeyHint("N", "Cancel"),
		)

	case ModalHelp:
		help := strings.Join([]string{
			styleTitle.Render("Pushpin Keybindings"),
			"",
			stylePinRed.Render("Global   ") + "1/2/3 or Tab switch tab · p switch profile · r refresh · q quit",
			stylePinRed.Render("Posts    ") + "j/k move · f filter · / search · Enter preview · n new ($EDITOR)",
			"         e edit markdown · x edit post CSS · v toggle published/unlisted",
			"         c copy URL · o open in browser · d delete",
			stylePinRed.Render("Site     ") + "e edit metadata · c edit site CSS ($EDITOR) · n edit nav JSON",
			stylePinRed.Render("Tokens   ") + "n create token · c copy last token · d revoke token",
			"",
			renderKeyHint("Esc / ?", "close"),
		}, "\n")
		return styleModal.Width(boxW).Render(help)
	}
	return ""
}

func (m Model) renderToast(width int) string {
	if m.errMsg != "" {
		return styleErrorToast.Width(max(width-2, 40)).Render("✕ " + m.errMsg)
	}
	if m.statusMsg != "" && m.toastTTL > 0 {
		barW := 8
		filled := int(math.Round(float64(barW) * float64(m.toastTTL) / float64(max(m.toastMaxTTL, 1))))
		bar := stylePinRed.Render(strings.Repeat("━", filled)) + styleMuted.Render(strings.Repeat("─", max(barW-filled, 0)))
		return styleToast.Render(bar + " " + m.statusMsg)
	}
	return ""
}

func (m Model) renderFooter() string {
	switch m.activeTab {
	case TabPosts:
		return strings.Join([]string{
			renderKeyHint("j/k", "move"),
			renderKeyHint("n", "new"),
			renderKeyHint("e", "edit"),
			renderKeyHint("x", "css"),
			renderKeyHint("v", "pub/unlist"),
			renderKeyHint("c", "copy"),
			renderKeyHint("o", "open"),
			renderKeyHint("d", "del"),
			renderKeyHint("f", "filter"),
			renderKeyHint("/", "search"),
			renderKeyHint("p", "profile"),
			renderKeyHint("?", "help"),
			renderKeyHint("q", "quit"),
		}, "  ")
	case TabSite:
		return strings.Join([]string{
			renderKeyHint("e", "edit info"),
			renderKeyHint("c", "site CSS"),
			renderKeyHint("n", "nav JSON"),
			renderKeyHint("p", "profile"),
			renderKeyHint("r", "refresh"),
			renderKeyHint("?", "help"),
			renderKeyHint("q", "quit"),
		}, "  ")
	case TabTokens:
		return strings.Join([]string{
			renderKeyHint("n", "new token"),
			renderKeyHint("c", "copy"),
			renderKeyHint("d", "revoke"),
			renderKeyHint("p", "profile"),
			renderKeyHint("r", "refresh"),
			renderKeyHint("?", "help"),
			renderKeyHint("q", "quit"),
		}, "  ")
	}
	return ""
}

func shortDate(iso string) string {
	if len(iso) >= 10 {
		return iso[:10]
	}
	return iso
}

func truncate(s string, maxLen int) string {
	if maxLen <= 1 {
		return s
	}
	runes := []rune(s)
	if len(runes) <= maxLen {
		return s
	}
	return string(runes[:maxLen-1]) + "…"
}

func fallbackDash(s string) string {
	if strings.TrimSpace(s) == "" {
		return styleMuted.Render("(empty)")
	}
	return s
}

func jsonPrettyNav(nav []api.NavItem) (string, error) {
	if len(nav) == 0 {
		return styleMuted.Render("  (none)"), nil
	}
	var lines []string
	for _, item := range nav {
		lines = append(lines, fmt.Sprintf("  %s %s %s", styleViolet.Render("•"), item.Label, styleMuted.Render("("+item.Href+")")))
	}
	return strings.Join(lines, "\n"), nil
}
