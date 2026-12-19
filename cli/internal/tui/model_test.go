package tui

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"

	tea "github.com/charmbracelet/bubbletea"
	"github.com/charmbracelet/bubbles/spinner"

	"pushpin/internal/api"
	"pushpin/internal/config"
)

func runCmd(t *testing.T, m Model, cmd tea.Cmd) Model {
	t.Helper()
	if cmd == nil {
		return m
	}
	msg := cmd()
	if msg == nil {
		return m
	}
	switch msg.(type) {
	case animTickMsg, spinner.TickMsg:
		return m
	}
	if batch, ok := msg.(tea.BatchMsg); ok {
		for _, sub := range batch {
			m = runCmd(t, m, sub)
		}
		return m
	}
	next, nextCmd := m.Update(msg)
	m = next.(Model)
	if nextCmd != nil {
		m = runCmd(t, m, nextCmd)
	}
	return m
}

func TestTUIWorkflows(t *testing.T) {
	var deleted atomic.Bool
	vis := "unlisted"

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch {
		case r.Method == http.MethodGet && r.URL.Path == "/api/posts":
			if deleted.Load() {
				_, _ = w.Write([]byte(`{"posts":[]}`))
				return
			}
			title := "First Essay"
			u := "http://x/first-essay"
			posts := []api.Post{{
				ID:          "post_1",
				Slug:        "first-essay",
				Kind:        "article",
				Visibility:  vis,
				Title:       &title,
				Tags:        []string{"writing"},
				URL:         &u,
				UnlistedURL: "http://x/u/tok1",
				PublishedAt: "2026-12-06T00:00:00Z",
				Views:       4,
			}}
			_ = json.NewEncoder(w).Encode(map[string]any{"posts": posts})
			return

		case r.Method == http.MethodPatch && r.URL.Path == "/api/posts/first-essay":
			vis = "published"
			_, _ = w.Write([]byte(`{"id":"post_1","slug":"first-essay","kind":"article","visibility":"published","url":"http://x/first-essay","unlisted_url":"http://x/u/tok1"}`))
			return

		case r.Method == http.MethodDelete && r.URL.Path == "/api/posts/first-essay":
			deleted.Store(true)
			_, _ = w.Write([]byte(`{"deleted":true}`))
			return

		case r.Method == http.MethodGet && r.URL.Path == "/api/site":
			_, _ = w.Write([]byte(`{"id":"default","handle":"default","title":"Test Blog","description":"Desc","author":"Amec","nav":[],"custom_css":"body{}","updated_at":"2026-12-06T00:00:00Z"}`))
			return

		case r.Method == http.MethodGet && r.URL.Path == "/api/tokens":
			_, _ = w.Write([]byte(`{"tokens":[]}`))
			return

		case r.Method == http.MethodPost && r.URL.Path == "/api/tokens":
			w.WriteHeader(http.StatusCreated)
			_, _ = w.Write([]byte(`{"id":"tok_1","name":"laptop","prefix":"mb_abc","token":"mb_abc123","created_at":"2026-12-06T00:00:00Z"}`))
			return
		}
		w.WriteHeader(http.StatusNotFound)
	}))
	defer srv.Close()

	cfg := &config.Config{Profiles: map[string]config.Profile{}}
	target := &config.ResolvedTarget{Name: "local", URL: srv.URL, Token: "tok"}
	client := api.NewClient(srv.URL, "tok")

	m := NewModel(cfg, target, "", client)
	m = runCmd(t, m, m.Init())
	nextM, _ := m.Update(tea.WindowSizeMsg{Width: 110, Height: 30})
	m = nextM.(Model)

	view := m.View()
	if !strings.Contains(view, "First Essay") {
		t.Fatalf("expected First Essay in initial view, got:\n%s", view)
	}
	lines := strings.Split(view, "\n")
	if len(lines) != 30 {
		t.Fatalf("expected pinned view height of 30 lines, got %d", len(lines))
	}
	if !strings.Contains(lines[len(lines)-1], "quit") {
		t.Fatalf("expected footer pinned at bottom line, got %q", lines[len(lines)-1])
	}

	// Toggle visibility with 'v' -> reloads as published
	updated, cmd := m.Update(tea.KeyMsg{Type: tea.KeyRunes, Runes: []rune{'v'}})
	m = runCmd(t, updated.(Model), cmd)
	if !strings.Contains(m.View(), "● published") {
		t.Fatalf("expected published visibility after toggle, got:\n%s", m.View())
	}

	// Filter to notes -> empty list
	updated, _ = m.Update(tea.KeyMsg{Type: tea.KeyRunes, Runes: []rune{'f'}}) // published
	updated, _ = updated.Update(tea.KeyMsg{Type: tea.KeyRunes, Runes: []rune{'f'}}) // unlisted
	updated, _ = updated.Update(tea.KeyMsg{Type: tea.KeyRunes, Runes: []rune{'f'}}) // article
	updated, _ = updated.Update(tea.KeyMsg{Type: tea.KeyRunes, Runes: []rune{'f'}}) // note
	m = updated.(Model)
	if !strings.Contains(m.View(), "No matching posts") {
		t.Fatalf("expected empty note filter view, got:\n%s", m.View())
	}

	// Cycle back to all (page -> all)
	updated, _ = m.Update(tea.KeyMsg{Type: tea.KeyRunes, Runes: []rune{'f'}}) // page
	updated, _ = updated.Update(tea.KeyMsg{Type: tea.KeyRunes, Runes: []rune{'f'}}) // all
	m = updated.(Model)

	// Switch to Site tab ('2')
	updated, cmd = m.Update(tea.KeyMsg{Type: tea.KeyRunes, Runes: []rune{'2'}})
	m = runCmd(t, updated.(Model), cmd)
	if !strings.Contains(m.View(), "Test Blog") {
		t.Fatalf("expected Test Blog on Site tab, got:\n%s", m.View())
	}

	// Switch to Tokens tab ('3') and create token
	updated, cmd = m.Update(tea.KeyMsg{Type: tea.KeyRunes, Runes: []rune{'3'}})
	m = runCmd(t, updated.(Model), cmd)
	updated, _ = m.Update(tea.KeyMsg{Type: tea.KeyRunes, Runes: []rune{'n'}})
	m = updated.(Model)
	for _, r := range "laptop" {
		updated, _ = m.Update(tea.KeyMsg{Type: tea.KeyRunes, Runes: []rune{r}})
		m = updated.(Model)
	}
	updated, cmd = m.Update(tea.KeyMsg{Type: tea.KeyEnter})
	m = runCmd(t, updated.(Model), cmd)
	if !strings.Contains(m.View(), "mb_abc123") {
		t.Fatalf("expected created token banner in Tokens view, got:\n%s", m.View())
	}

	// Switch back to Posts tab ('1') and delete post via confirmation modal
	updated, cmd = m.Update(tea.KeyMsg{Type: tea.KeyRunes, Runes: []rune{'1'}})
	m = runCmd(t, updated.(Model), cmd)
	updated, _ = m.Update(tea.KeyMsg{Type: tea.KeyRunes, Runes: []rune{'d'}})
	m = updated.(Model)
	if !strings.Contains(m.View(), `Delete post "first-essay"?`) {
		t.Fatalf("expected delete confirmation modal, got:\n%s", m.View())
	}
	updated, cmd = m.Update(tea.KeyMsg{Type: tea.KeyRunes, Runes: []rune{'y'}})
	m = runCmd(t, updated.(Model), cmd)
	if !deleted.Load() || !strings.Contains(m.View(), "No matching posts") {
		t.Fatalf("expected post deleted, got:\n%s", m.View())
	}
}

func TestSpringAnimationsSettle(t *testing.T) {
	cfg := &config.Config{Profiles: map[string]config.Profile{}}
	target := &config.ResolvedTarget{Name: "local", URL: "http://127.0.0.1:8790", Token: "tok"}
	m := NewModel(cfg, target, "", api.NewClient(target.URL, target.Token))

	m.tabTarget = 2
	m.triggerDetailReveal()
	m.setToast("Published!")

	if !m.needsAnimation() {
		t.Fatal("expected needsAnimation() == true before ticks")
	}

	// Simulate up to 300 frames (5 seconds at 60 FPS)
	for i := 0; i < 300; i++ {
		next, _ := m.Update(animTickMsg{})
		m = next.(Model)
	}

	if m.needsAnimation() {
		t.Fatalf("expected animations to settle: tabPos=%v detail=%v toastTTL=%d",
			m.tabPos, m.detailProgress, m.toastTTL)
	}
	if m.statusMsg != "" {
		t.Fatalf("expected toast statusMsg cleared after TTL, got %q", m.statusMsg)
	}
}
