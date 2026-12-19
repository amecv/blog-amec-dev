package sys

import (
	"fmt"
	"os"
	"os/exec"
	"runtime"
	"strings"
)

func CopyToClipboard(text string) (string, error) {
	attempts := []struct {
		cmd  string
		args []string
	}{
		{"wl-copy", nil},
		{"xclip", []string{"-selection", "clipboard"}},
		{"xsel", []string{"--clipboard", "--input"}},
		{"pbcopy", nil},
	}

	for _, a := range attempts {
		if _, err := exec.LookPath(a.cmd); err != nil {
			continue
		}
		cmd := exec.Command(a.cmd, a.args...)
		cmd.Stdin = strings.NewReader(text)
		if err := cmd.Run(); err == nil {
			return a.cmd, nil
		}
	}
	return "", fmt.Errorf("no clipboard utility available (tried wl-copy, xclip, xsel, pbcopy)")
}

func OpenInBrowser(rawURL string) error {
	var cmdName string
	if runtime.GOOS == "darwin" {
		cmdName = "open"
	} else {
		cmdName = "xdg-open"
	}
	if _, err := exec.LookPath(cmdName); err != nil {
		return fmt.Errorf("%s not found in PATH", cmdName)
	}
	return exec.Command(cmdName, rawURL).Start()
}

func EditorCommand(filePath string) *exec.Cmd {
	editor := strings.TrimSpace(os.Getenv("VISUAL"))
	if editor == "" {
		editor = strings.TrimSpace(os.Getenv("EDITOR"))
	}
	if editor == "" {
		for _, candidate := range []string{"nvim", "vim", "vi", "nano"} {
			if _, err := exec.LookPath(candidate); err == nil {
				editor = candidate
				break
			}
		}
	}
	if editor == "" {
		editor = "vi"
	}

	parts := strings.Fields(editor)
	args := append(parts[1:], filePath)
	return exec.Command(parts[0], args...)
}
