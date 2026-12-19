package config

import (
	"os"
	"path/filepath"
	"testing"
)

func TestSaveAndLoadPermissions(t *testing.T) {
	dir := t.TempDir()
	cfgPath := filepath.Join(dir, "pushpin", "config.toml")

	cfg := &Config{
		DefaultProfile: "prod",
		Profiles: map[string]Profile{
			"prod": {
				URL:      "https://blog.example.com/",
				TokenEnv: "MY_BLOG_TOKEN",
			},
		},
	}

	if err := Save(cfgPath, cfg); err != nil {
		t.Fatalf("Save failed: %v", err)
	}

	info, err := os.Stat(cfgPath)
	if err != nil {
		t.Fatalf("Stat failed: %v", err)
	}
	if mode := info.Mode().Perm(); mode != 0o600 {
		t.Fatalf("expected 0600 file permissions, got %o", mode)
	}

	loaded, err := Load(cfgPath)
	if err != nil {
		t.Fatalf("Load failed: %v", err)
	}
	if loaded.DefaultProfile != "prod" {
		t.Fatalf("expected default_profile prod, got %q", loaded.DefaultProfile)
	}
	if loaded.Profiles["prod"].TokenEnv != "MY_BLOG_TOKEN" {
		t.Fatalf("unexpected token_env: %+v", loaded.Profiles["prod"])
	}
}

func TestResolveTargetPrecedenceAndDevVarsFallback(t *testing.T) {
	tmp := t.TempDir()
	devVars := filepath.Join(tmp, ".dev.vars")
	if err := os.WriteFile(devVars, []byte("# comment\nADMIN_TOKEN=dev-from-file\n"), 0o600); err != nil {
		t.Fatal(err)
	}

	oldWd, err := os.Getwd()
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = os.Chdir(oldWd) }()
	if err := os.Chdir(tmp); err != nil {
		t.Fatal(err)
	}

	t.Setenv("PUSHPIN_TOKEN", "")
	t.Setenv("PUSHPIN_TOKEN_CMD", "")
	t.Setenv("PROD_TOKEN", "from-env")

	cfg := &Config{
		DefaultProfile: "prod",
		Profiles: map[string]Profile{
			"prod": {
				URL:      "https://blog.example.com/",
				TokenEnv: "PROD_TOKEN",
				TokenCmd: "printf 'from-cmd'",
				Token:    "from-static",
			},
		},
	}

	// token_cmd beats token_env and static token
	target, err := ResolveTarget(cfg, OverrideOptions{})
	if err != nil {
		t.Fatalf("ResolveTarget failed: %v", err)
	}
	if target.URL != "https://blog.example.com" {
		t.Fatalf("expected trimmed URL, got %q", target.URL)
	}
	if target.Token != "from-cmd" {
		t.Fatalf("expected token_cmd to win, got %q", target.Token)
	}

	// --token flag beats everything
	flagTarget, err := ResolveTarget(cfg, OverrideOptions{Token: "flag-tok"})
	if err != nil {
		t.Fatal(err)
	}
	if flagTarget.Token != "flag-tok" {
		t.Fatalf("expected --token to win, got %q", flagTarget.Token)
	}

	// --local falls back to .dev.vars ADMIN_TOKEN
	localTarget, err := ResolveTarget(cfg, OverrideOptions{Local: true})
	if err != nil {
		t.Fatal(err)
	}
	if localTarget.URL != DefaultLocalURL {
		t.Fatalf("expected %s, got %q", DefaultLocalURL, localTarget.URL)
	}
	if localTarget.Token != "dev-from-file" {
		t.Fatalf("expected .dev.vars fallback token, got %q", localTarget.Token)
	}

	// token_env works when token_cmd is unset
	cfg.Profiles["prod"] = Profile{URL: "https://blog.example.com", TokenEnv: "PROD_TOKEN"}
	envTarget, err := ResolveTarget(cfg, OverrideOptions{Profile: "prod"})
	if err != nil {
		t.Fatal(err)
	}
	if envTarget.Token != "from-env" {
		t.Fatalf("expected token_env, got %q", envTarget.Token)
	}
}
