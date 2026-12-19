package media

import (
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"pushpin/internal/api"
)

var (
	// Matches ![alt](<path>) or ![alt](path "title")
	mdImageRe = regexp.MustCompile(`!\[[^\]]*\]\(\s*(?:<([^>\n]+)>|([^\s)]+))(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)`)
	// Matches <img|video|audio|source ... src="path"> or src='path'
	htmlMediaRe = regexp.MustCompile(`(?i)<(?:img|video|audio|source)\b[^>]*?\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')`)
)

func isRemoteOrSpecial(ref string) bool {
	trimmed := strings.TrimSpace(ref)
	if trimmed == "" {
		return true
	}
	lower := strings.ToLower(trimmed)
	return strings.HasPrefix(lower, "http://") ||
		strings.HasPrefix(lower, "https://") ||
		strings.HasPrefix(lower, "mailto:") ||
		strings.HasPrefix(lower, "data:") ||
		strings.HasPrefix(lower, "#") ||
		strings.HasPrefix(lower, "/media/")
}

func normalizeRelPath(raw string) string {
	s := strings.TrimSpace(raw)
	s = strings.TrimPrefix(s, "./")
	s = strings.TrimLeft(s, "/")
	return filepath.ToSlash(filepath.Clean(s))
}

// ScanLocalMedia finds relative local image references in Markdown/HTML and reads them relative to baseDir.
func ScanLocalMedia(markdown, baseDir string) (files []api.MediaFile, missing []string, err error) {
	if baseDir == "" {
		baseDir = "."
	}

	var candidates []string
	for _, m := range mdImageRe.FindAllStringSubmatch(markdown, -1) {
		if m[1] != "" {
			candidates = append(candidates, m[1])
		} else if m[2] != "" {
			candidates = append(candidates, m[2])
		}
	}
	for _, m := range htmlMediaRe.FindAllStringSubmatch(markdown, -1) {
		if m[1] != "" {
			candidates = append(candidates, m[1])
		} else if m[2] != "" {
			candidates = append(candidates, m[2])
		}
	}

	seen := make(map[string]bool)
	for _, raw := range candidates {
		if isRemoteOrSpecial(raw) {
			continue
		}
		norm := normalizeRelPath(raw)
		if norm == "" || norm == "." || seen[norm] {
			continue
		}
		seen[norm] = true

		absPath := raw
		if !filepath.IsAbs(absPath) {
			absPath = filepath.Join(baseDir, filepath.FromSlash(norm))
		}

		data, readErr := os.ReadFile(absPath)
		if readErr != nil {
			if os.IsNotExist(readErr) {
				missing = append(missing, raw)
				continue
			}
			return nil, nil, readErr
		}

		files = append(files, api.MediaFile{
			FieldName: norm,
			Filename:  filepath.Base(absPath),
			Data:      data,
		})
	}

	return files, missing, nil
}
