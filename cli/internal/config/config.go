package config

import (
	"bytes"
	"errors"
	"fmt"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"

	"github.com/BurntSushi/toml"
)

const DefaultLocalURL = "http://127.0.0.1:8790"

type Profile struct {
	URL      string `toml:"url"`
	TokenEnv string `toml:"token_env,omitempty"`
	TokenCmd string `toml:"token_cmd,omitempty"`
	Token    string `toml:"token,omitempty"`
}

type Config struct {
	DefaultProfile string             `toml:"default_profile"`
	Profiles       map[string]Profile `toml:"profiles"`
}

type OverrideOptions struct {
	Profile  string
	Local    bool
	URL      string
	Token    string
	TokenCmd string
}

type ResolvedTarget struct {
	Name  string
	URL   string
	Token string
}

func DefaultPath() (string, error) {
	if p := strings.TrimSpace(os.Getenv("PUSHPIN_CONFIG")); p != "" {
		return p, nil
	}
	if xdg := strings.TrimSpace(os.Getenv("XDG_CONFIG_HOME")); xdg != "" {
		return filepath.Join(xdg, "pushpin", "config.toml"), nil
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return "", fmt.Errorf("resolve home directory: %w", err)
	}
	return filepath.Join(home, ".config", "pushpin", "config.toml"), nil
}

func Load(configPath string) (*Config, error) {
	cfg := &Config{
		Profiles: map[string]Profile{},
	}
	if configPath == "" {
		var err error
		configPath, err = DefaultPath()
		if err != nil {
			return nil, err
		}
	}

	data, err := os.ReadFile(configPath)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return cfg, nil
		}
		return nil, fmt.Errorf("read config %s: %w", configPath, err)
	}

	if _, err := toml.Decode(string(data), cfg); err != nil {
		return nil, fmt.Errorf("parse config %s: %w", configPath, err)
	}
	if cfg.Profiles == nil {
		cfg.Profiles = map[string]Profile{}
	}
	return cfg, nil
}

func Save(configPath string, cfg *Config) error {
	if configPath == "" {
		var err error
		configPath, err = DefaultPath()
		if err != nil {
			return err
		}
	}
	if cfg.Profiles == nil {
		cfg.Profiles = map[string]Profile{}
	}

	dir := filepath.Dir(configPath)
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return fmt.Errorf("create config directory %s: %w", dir, err)
	}

	var buf bytes.Buffer
	enc := toml.NewEncoder(&buf)
	if err := enc.Encode(cfg); err != nil {
		return fmt.Errorf("encode config: %w", err)
	}

	if err := os.WriteFile(configPath, buf.Bytes(), 0o600); err != nil {
		return fmt.Errorf("write config %s: %w", configPath, err)
	}
	return nil
}

func ListProfiles(cfg *Config) []string {
	seen := map[string]bool{"local": true}
	if cfg != nil {
		for k := range cfg.Profiles {
			seen[k] = true
		}
	}
	names := make([]string, 0, len(seen))
	for k := range seen {
		names = append(names, k)
	}
	sort.Slice(names, func(i, j int) bool {
		if names[i] == "local" {
			return true
		}
		if names[j] == "local" {
			return false
		}
		return names[i] < names[j]
	})
	return names
}

func ResolveTarget(cfg *Config, opts OverrideOptions) (*ResolvedTarget, error) {
	if cfg == nil {
		cfg = &Config{Profiles: map[string]Profile{}}
	}

	profileName := strings.TrimSpace(opts.Profile)
	if opts.Local {
		profileName = "local"
	} else if profileName == "" {
		if strings.TrimSpace(cfg.DefaultProfile) != "" {
			profileName = strings.TrimSpace(cfg.DefaultProfile)
		} else {
			profileName = "local"
		}
	}

	prof, exists := cfg.Profiles[profileName]
	if !exists && profileName == "local" {
		prof = Profile{URL: DefaultLocalURL}
	} else if !exists && strings.TrimSpace(opts.URL) == "" {
		return nil, fmt.Errorf("profile %q not found in config", profileName)
	}

	baseURL := strings.TrimSpace(opts.URL)
	if baseURL == "" {
		baseURL = strings.TrimSpace(prof.URL)
	}
	if baseURL == "" && profileName == "local" {
		baseURL = DefaultLocalURL
	}
	baseURL = strings.TrimRight(baseURL, "/")
	if baseURL == "" {
		return nil, fmt.Errorf("profile %q has no URL configured", profileName)
	}

	token, err := resolveToken(profileName, baseURL, prof, opts)
	if err != nil {
		return nil, err
	}

	return &ResolvedTarget{
		Name:  profileName,
		URL:   baseURL,
		Token: token,
	}, nil
}

func resolveToken(profileName, baseURL string, prof Profile, opts OverrideOptions) (string, error) {
	// 1. Explicit --token flag or $PUSHPIN_TOKEN
	if tok := strings.TrimSpace(opts.Token); tok != "" {
		return tok, nil
	}
	if tok := strings.TrimSpace(os.Getenv("PUSHPIN_TOKEN")); tok != "" {
		return tok, nil
	}

	// 2. Explicit --token-cmd flag or $PUSHPIN_TOKEN_CMD
	if cmd := strings.TrimSpace(opts.TokenCmd); cmd != "" {
		return runTokenCmd(cmd)
	}
	if cmd := strings.TrimSpace(os.Getenv("PUSHPIN_TOKEN_CMD")); cmd != "" {
		return runTokenCmd(cmd)
	}

	// 3. Profile token_cmd
	if cmd := strings.TrimSpace(prof.TokenCmd); cmd != "" {
		return runTokenCmd(cmd)
	}

	// 4. Profile token_env
	if envKey := strings.TrimSpace(prof.TokenEnv); envKey != "" {
		if tok := strings.TrimSpace(os.Getenv(envKey)); tok != "" {
			return tok, nil
		}
	}

	// 5. Profile token
	if tok := strings.TrimSpace(prof.Token); tok != "" {
		return tok, nil
	}

	// 6. Local .dev.vars fallback for localhost / local profile
	if profileName == "local" || isLocalURL(baseURL) {
		if tok := readDevVarsAdminToken(); tok != "" {
			return tok, nil
		}
	}

	return "", nil
}

func runTokenCmd(command string) (string, error) {
	cmd := exec.Command("sh", "-c", command)
	out, err := cmd.Output()
	if err != nil {
		return "", fmt.Errorf("token_cmd %q failed: %w", command, err)
	}
	return strings.TrimSpace(string(out)), nil
}

func isLocalURL(rawURL string) bool {
	u, err := url.Parse(rawURL)
	if err != nil {
		return false
	}
	host := strings.ToLower(u.Hostname())
	return host == "localhost" || host == "127.0.0.1" || host == "::1"
}

func readDevVarsAdminToken() string {
	candidates := []string{".dev.vars", filepath.Join("..", ".dev.vars")}
	for _, p := range candidates {
		data, err := os.ReadFile(p)
		if err != nil {
			continue
		}
		for _, line := range strings.Split(string(data), "\n") {
			trimmed := strings.TrimSpace(line)
			if trimmed == "" || strings.HasPrefix(trimmed, "#") {
				continue
			}
			k, v, ok := strings.Cut(trimmed, "=")
			if !ok {
				continue
			}
			if strings.TrimSpace(k) == "ADMIN_TOKEN" {
				val := strings.TrimSpace(v)
				val = strings.Trim(val, `"'`)
				if val != "" {
					return val
				}
			}
		}
	}
	return ""
}
