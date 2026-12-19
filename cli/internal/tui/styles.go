package tui

import (
	"fmt"
	"strings"

	"github.com/charmbracelet/lipgloss"
)

var (
	colorPinRed   = lipgloss.AdaptiveColor{Light: "#B42326", Dark: "#F25555"}
	colorPinRedBg = lipgloss.Color("#C93235")
	colorSky      = lipgloss.AdaptiveColor{Light: "#1D4ED8", Dark: "#93C5FD"}
	colorViolet   = lipgloss.AdaptiveColor{Light: "#6D28D9", Dark: "#C4B5FD"}
	colorEmerald  = lipgloss.AdaptiveColor{Light: "#047857", Dark: "#34D399"}
	colorAmber    = lipgloss.AdaptiveColor{Light: "#B45309", Dark: "#FBBF24"}
	colorRed      = lipgloss.AdaptiveColor{Light: "#B91C1C", Dark: "#FCA5A5"}
	colorMuted    = lipgloss.AdaptiveColor{Light: "#52525B", Dark: "#94949E"}
	colorBorder   = lipgloss.AdaptiveColor{Light: "#D4D4D8", Dark: "#52525B"}
	colorText     = lipgloss.AdaptiveColor{Light: "#111113", Dark: "#EDEDEF"}

	styleTitle = lipgloss.NewStyle().
			Bold(true).
			Foreground(colorText)

	styleProfileBadge = lipgloss.NewStyle().
				Foreground(colorText)

	styleCountBadge = lipgloss.NewStyle().
			Foreground(colorMuted)

	styleTabActive = lipgloss.NewStyle().
			Bold(true).
			Foreground(colorText).
			Padding(0, 2)

	styleTabInactive = lipgloss.NewStyle().
				Foreground(colorMuted).
				Padding(0, 2)

	stylePane = lipgloss.NewStyle().
			Border(lipgloss.RoundedBorder()).
			BorderForeground(colorBorder).
			Padding(0, 1)

	stylePaneAccent = lipgloss.NewStyle().
			Border(lipgloss.RoundedBorder()).
			BorderForeground(colorText).
			Padding(0, 1)

	styleSelectedRow = lipgloss.NewStyle().
				Bold(true).
				Foreground(colorText)

	styleMuted   = lipgloss.NewStyle().Foreground(colorMuted)
	stylePinRed  = lipgloss.NewStyle().Foreground(colorPinRed)
	styleSky     = lipgloss.NewStyle().Foreground(colorSky)
	styleViolet  = lipgloss.NewStyle().Foreground(colorViolet)
	styleEmerald = lipgloss.NewStyle().Foreground(colorEmerald)
	styleAmber   = lipgloss.NewStyle().Foreground(colorAmber)
	styleRed     = lipgloss.NewStyle().Foreground(colorRed)

	styleURLBox = lipgloss.NewStyle().
			Foreground(colorSky).
			Underline(true)

	styleTagPill = lipgloss.NewStyle().
			Foreground(colorViolet)

	styleFilterActive = lipgloss.NewStyle().
				Bold(true).
				Foreground(lipgloss.Color("#FAFAFA")).
				Background(colorPinRedBg).
				Padding(0, 1)

	styleFilterInactive = lipgloss.NewStyle().
				Foreground(colorMuted).
				Padding(0, 1)

	styleBanner = lipgloss.NewStyle().
			Border(lipgloss.RoundedBorder()).
			BorderForeground(colorEmerald).
			Padding(0, 1)

	styleModal = lipgloss.NewStyle().
			Border(lipgloss.RoundedBorder()).
			BorderForeground(colorText).
			Padding(1, 2)

	styleToast = lipgloss.NewStyle().
			Foreground(colorText)

	styleErrorToast = lipgloss.NewStyle().
			Bold(true).
			Foreground(colorRed)

	styleKeycap = lipgloss.NewStyle().
			Bold(true).
			Foreground(colorText)
)

func renderKindPill(kind string) string {
	switch kind {
	case "article":
		return lipgloss.NewStyle().Bold(true).Foreground(colorSky).Render("ART ")
	case "note":
		return lipgloss.NewStyle().Bold(true).Foreground(colorViolet).Render("NOTE")
	case "page":
		return lipgloss.NewStyle().Bold(true).Foreground(colorAmber).Render("PAGE")
	default:
		return styleMuted.Render(strings.ToUpper(kind))
	}
}

func renderStatusBadge(visibility string) string {
	if visibility == "published" {
		return styleEmerald.Bold(true).Render("● published")
	}
	return styleAmber.Bold(true).Render("○ unlisted")
}

func renderTagPills(tags []string) string {
	if len(tags) == 0 {
		return ""
	}
	pills := make([]string, 0, len(tags))
	for _, t := range tags {
		pills = append(pills, styleTagPill.Render("#"+t))
	}
	return strings.Join(pills, "  ")
}

func renderKeyHint(key, label string) string {
	return styleKeycap.Render(key) + " " + styleMuted.Render(label)
}

// tintMarkdownPreview adds lightweight syntax tinting for the post inspector pane.
func tintMarkdownPreview(raw string, maxLines int) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return styleMuted.Render("(empty)")
	}
	lines := strings.Split(trimmed, "\n")
	truncated := false
	if len(lines) > maxLines {
		lines = lines[:maxLines]
		truncated = true
	}

	inCode := false
	out := make([]string, 0, len(lines)+1)
	for _, line := range lines {
		t := strings.TrimSpace(line)
		if strings.HasPrefix(t, "```") {
			inCode = !inCode
			out = append(out, styleMuted.Render(line))
			continue
		}
		if inCode {
			out = append(out, styleSky.Render(line))
			continue
		}
		switch {
		case strings.HasPrefix(t, "#"):
			out = append(out, styleTitle.Render(line))
		case strings.HasPrefix(t, ">"):
			out = append(out, styleAmber.Render(line))
		case strings.HasPrefix(t, "- ") || strings.HasPrefix(t, "* "):
			out = append(out, styleViolet.Render("•")+line[1:])
		case t == "---":
			out = append(out, styleMuted.Render("───"))
		default:
			out = append(out, line)
		}
	}
	if truncated {
		out = append(out, styleMuted.Render("…"))
	}
	return strings.Join(out, "\n")
}

// tintCSSPreview renders line-numbered, lightly tinted CSS lines for the Site & CSS tab.
func tintCSSPreview(raw string, maxLines int) string {
	trimmed := strings.TrimRight(raw, "\n")
	if strings.TrimSpace(trimmed) == "" {
		return styleMuted.Render("No custom CSS set yet. Press 'c' to edit in $EDITOR.")
	}
	lines := strings.Split(trimmed, "\n")
	truncated := false
	if len(lines) > maxLines {
		lines = lines[:maxLines]
		truncated = true
	}

	out := make([]string, 0, len(lines)+1)
	for i, line := range lines {
		ln := styleMuted.Render(fmt.Sprintf("%3d │ ", i+1))
		t := strings.TrimSpace(line)
		switch {
		case strings.HasPrefix(t, "/*") || strings.HasPrefix(t, "*"):
			out = append(out, ln+styleMuted.Render(line))
		case strings.Contains(t, "{") || strings.Contains(t, "}"):
			out = append(out, ln+stylePinRed.Render(line))
		case strings.Contains(t, ":"):
			k, v, _ := strings.Cut(line, ":")
			out = append(out, ln+styleSky.Render(k)+":"+styleEmerald.Render(v))
		default:
			out = append(out, ln+line)
		}
	}
	if truncated {
		out = append(out, styleMuted.Render("    …"))
	}
	return strings.Join(out, "\n")
}
