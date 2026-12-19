package main

import (
	"bufio"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"

	tea "github.com/charmbracelet/bubbletea"

	"pushpin/internal/api"
	"pushpin/internal/config"
	"pushpin/internal/media"
	"pushpin/internal/sys"
	"pushpin/internal/tui"
)

func main() {
	if err := run(os.Args[1:]); err != nil {
		fmt.Fprintf(os.Stderr, "error: %v\n", err)
		os.Exit(1)
	}
}

func run(args []string) error {
	var opts config.OverrideOptions
	var configPath string

	fs := flag.NewFlagSet("pushpin", flag.ContinueOnError)
	fs.SetOutput(os.Stderr)
	fs.StringVar(&opts.Profile, "profile", "", "Profile name")
	fs.StringVar(&opts.Profile, "p", "", "Profile name (shorthand)")
	fs.BoolVar(&opts.Local, "local", false, "Use local dev profile")
	fs.StringVar(&opts.URL, "url", "", "Override blog base URL")
	fs.StringVar(&opts.Token, "token", "", "Override Bearer token")
	fs.StringVar(&opts.TokenCmd, "token-cmd", "", "Override token shell command")
	fs.StringVar(&configPath, "config", "", "Path to config.toml")
	fs.Usage = printUsage

	if err := fs.Parse(args); err != nil {
		if err == flag.ErrHelp {
			return nil
		}
		return err
	}

	rest := fs.Args()
	if len(rest) > 0 && (rest[0] == "help" || rest[0] == "-h" || rest[0] == "--help") {
		printUsage()
		return nil
	}

	cfg, err := config.Load(configPath)
	if err != nil {
		return err
	}

	if len(rest) > 0 && rest[0] == "profile" {
		return runProfileCmd(cfg, configPath, rest[1:])
	}

	target, err := config.ResolveTarget(cfg, opts)
	if err != nil {
		return err
	}

	if len(rest) == 0 {
		if target.Token == "" {
			return fmt.Errorf("no token resolved for profile %q (set --token, PUSHPIN_TOKEN, .dev.vars, or configure a profile)", target.Name)
		}
		client := api.NewClient(target.URL, target.Token)
		model := tui.NewModel(cfg, target, configPath, client)
		prog := tea.NewProgram(model, tea.WithAltScreen())
		_, err := prog.Run()
		return err
	}

	if target.Token == "" {
		return fmt.Errorf("no token resolved for profile %q", target.Name)
	}
	client := api.NewClient(target.URL, target.Token)

	sub := rest[0]
	subArgs := rest[1:]
	switch sub {
	case "post":
		return runPostCmd(client, subArgs)
	case "css":
		return runCSSCmd(client, subArgs)
	case "list":
		return runListCmd(client, subArgs)
	case "publish":
		return runVisibilityCmd(client, subArgs, "published")
	case "unlist":
		return runVisibilityCmd(client, subArgs, "unlisted")
	case "delete":
		return runDeleteCmd(client, subArgs)
	case "tokens":
		return runTokensCmd(client, subArgs)
	case "site":
		return runSiteCmd(client, subArgs)
	default:
		return fmt.Errorf("unknown command %q (run `pushpin help`)", sub)
	}
}

// parseMixedArgs parses flags even if they appear after positional arguments.
func parseMixedArgs(fs *flag.FlagSet, args []string, valueFlags map[string]bool) ([]string, error) {
	var flagsFirst []string
	var positionals []string

	for i := 0; i < len(args); i++ {
		a := args[i]
		if a == "--" {
			positionals = append(positionals, args[i+1:]...)
			break
		}
		if strings.HasPrefix(a, "-") && len(a) > 1 {
			flagsFirst = append(flagsFirst, a)
			name := strings.TrimLeft(a, "-")
			if eq := strings.IndexByte(name, '='); eq >= 0 {
				continue
			}
			if valueFlags[name] && i+1 < len(args) {
				i++
				flagsFirst = append(flagsFirst, args[i])
			}
		} else {
			positionals = append(positionals, a)
		}
	}

	if err := fs.Parse(flagsFirst); err != nil {
		return nil, err
	}
	return positionals, nil
}

func runPostCmd(client *api.Client, args []string) error {
	var unlisted, page bool
	var slug, title, tags, summary, cssPath, updateTarget string

	fs := flag.NewFlagSet("post", flag.ContinueOnError)
	fs.BoolVar(&unlisted, "unlisted", false, "Publish as unlisted preview")
	fs.BoolVar(&page, "page", false, "Publish as static page")
	fs.StringVar(&slug, "slug", "", "Explicit slug")
	fs.StringVar(&title, "title", "", "Explicit title")
	fs.StringVar(&tags, "tags", "", "Comma-separated tags")
	fs.StringVar(&summary, "summary", "", "Summary text")
	fs.StringVar(&cssPath, "css", "", "Per-post CSS file")
	fs.StringVar(&updateTarget, "update", "", "Update existing post by ID or slug")

	pos, err := parseMixedArgs(fs, args, map[string]bool{
		"slug": true, "title": true, "tags": true, "summary": true, "css": true, "update": true,
	})
	if err != nil {
		return err
	}
	if len(pos) < 1 {
		return fmt.Errorf("usage: pushpin post <file.md|-> [flags]")
	}

	src := pos[0]
	var mdBytes []byte
	var baseDir string
	if src == "-" {
		mdBytes, err = io.ReadAll(os.Stdin)
	} else {
		mdBytes, err = os.ReadFile(src)
		baseDir = filepath.Dir(src)
	}
	if err != nil {
		return err
	}

	var mediaFiles []api.MediaFile
	if baseDir != "" {
		var missing []string
		mediaFiles, missing, err = media.ScanLocalMedia(string(mdBytes), baseDir)
		if err != nil {
			return err
		}
		for _, m := range missing {
			fmt.Fprintf(os.Stderr, "warning: referenced local image not found: %s\n", m)
		}
	}

	var cssPtr *string
	if cssPath != "" {
		b, err := os.ReadFile(cssPath)
		if err != nil {
			return err
		}
		s := string(b)
		cssPtr = &s
	}

	opts := api.PublishOptions{
		Title:   title,
		Slug:    slug,
		Tags:    tags,
		Summary: summary,
		CSS:     cssPtr,
	}
	if unlisted {
		opts.Unlisted = &unlisted
	}
	if page {
		opts.Page = &page
	}

	var detail *api.PostDetail
	if updateTarget != "" {
		detail, err = client.UpdatePost(updateTarget, string(mdBytes), opts, mediaFiles)
	} else {
		detail, err = client.CreatePost(string(mdBytes), opts, mediaFiles)
	}
	if err != nil {
		return err
	}

	if detail.URL != nil && *detail.URL != "" {
		fmt.Println(*detail.URL)
	} else {
		fmt.Println(detail.UnlistedURL)
	}
	return nil
}

func runCSSCmd(client *api.Client, args []string) error {
	var postTarget string
	var getFlag, clearFlag bool

	fs := flag.NewFlagSet("css", flag.ContinueOnError)
	fs.StringVar(&postTarget, "post", "", "Target post ID or slug (defaults to site-wide CSS)")
	fs.BoolVar(&getFlag, "get", false, "Print current CSS")
	fs.BoolVar(&clearFlag, "clear", false, "Clear CSS")

	pos, err := parseMixedArgs(fs, args, map[string]bool{"post": true})
	if err != nil {
		return err
	}

	if clearFlag {
		if postTarget != "" {
			if err := client.DeletePostCSS(postTarget); err != nil {
				return err
			}
			fmt.Printf("Cleared CSS for %s\n", postTarget)
			return nil
		}
		if err := client.DeleteSiteCSS(); err != nil {
			return err
		}
		fmt.Println("Cleared site CSS")
		return nil
	}

	if getFlag || len(pos) == 0 {
		var css string
		if postTarget != "" {
			css, err = client.GetPostCSS(postTarget)
		} else {
			css, err = client.GetSiteCSS()
		}
		if err != nil {
			return err
		}
		fmt.Print(css)
		if css != "" && !strings.HasSuffix(css, "\n") {
			fmt.Println()
		}
		return nil
	}

	var data []byte
	if pos[0] == "-" {
		data, err = io.ReadAll(os.Stdin)
	} else {
		data, err = os.ReadFile(pos[0])
	}
	if err != nil {
		return err
	}

	if postTarget != "" {
		if err := client.PutPostCSS(postTarget, string(data)); err != nil {
			return err
		}
		fmt.Printf("Updated CSS for %s\n", postTarget)
		return nil
	}
	if err := client.PutSiteCSS(string(data)); err != nil {
		return err
	}
	fmt.Println("Updated site CSS")
	return nil
}

func runListCmd(client *api.Client, args []string) error {
	var visibility, kind string
	var asJSON bool

	fs := flag.NewFlagSet("list", flag.ContinueOnError)
	fs.StringVar(&visibility, "visibility", "", "Filter by visibility (published|unlisted)")
	fs.StringVar(&kind, "kind", "", "Filter by kind (article|note|page)")
	fs.BoolVar(&asJSON, "json", false, "Output JSON")

	if _, err := parseMixedArgs(fs, args, map[string]bool{"visibility": true, "kind": true}); err != nil {
		return err
	}

	posts, err := client.ListPosts(visibility, kind)
	if err != nil {
		return err
	}

	if asJSON {
		enc := json.NewEncoder(os.Stdout)
		enc.SetIndent("", "  ")
		return enc.Encode(posts)
	}

	if len(posts) == 0 {
		fmt.Println("No posts found.")
		return nil
	}

	for _, p := range posts {
		title := "(untitled)"
		if p.Title != nil && *p.Title != "" {
			title = *p.Title
		}
		date := p.PublishedAt
		if len(date) >= 10 {
			date = date[:10]
		}
		targetURL := p.UnlistedURL
		if p.URL != nil && *p.URL != "" {
			targetURL = *p.URL
		}
		fmt.Printf("%-10s  %-7s  %-10s  %4dv  %-28s  %s\n", date, p.Kind, p.Visibility, p.Views, p.Slug, title)
		_ = targetURL
	}
	return nil
}

func runVisibilityCmd(client *api.Client, args []string, vis string) error {
	if len(args) < 1 {
		return fmt.Errorf("usage: pushpin %s <idOrSlug>", map[string]string{"published": "publish", "unlisted": "unlist"}[vis])
	}
	updated, err := client.PatchPost(args[0], api.PostPatch{Visibility: &vis})
	if err != nil {
		return err
	}
	if updated.URL != nil && *updated.URL != "" {
		fmt.Println(*updated.URL)
	} else {
		fmt.Println(updated.UnlistedURL)
	}
	return nil
}

func runDeleteCmd(client *api.Client, args []string) error {
	var yes bool
	fs := flag.NewFlagSet("delete", flag.ContinueOnError)
	fs.BoolVar(&yes, "yes", false, "Skip confirmation prompt")
	fs.BoolVar(&yes, "y", false, "Skip confirmation prompt")
	pos, err := parseMixedArgs(fs, args, nil)
	if err != nil {
		return err
	}
	if len(pos) < 1 {
		return fmt.Errorf("usage: pushpin delete <idOrSlug> [--yes]")
	}
	target := pos[0]
	if !yes {
		fmt.Printf("Delete %q? [y/N]: ", target)
		reader := bufio.NewReader(os.Stdin)
		ans, _ := reader.ReadString('\n')
		ans = strings.TrimSpace(strings.ToLower(ans))
		if ans != "y" && ans != "yes" {
			fmt.Println("Cancelled.")
			return nil
		}
	}
	if err := client.DeletePost(target); err != nil {
		return err
	}
	fmt.Printf("Deleted %s\n", target)
	return nil
}

func runTokensCmd(client *api.Client, args []string) error {
	sub := "list"
	if len(args) > 0 {
		sub = args[0]
	}
	switch sub {
	case "list":
		tokens, err := client.ListTokens()
		if err != nil {
			return err
		}
		if len(tokens) == 0 {
			fmt.Println("No API tokens.")
			return nil
		}
		for _, t := range tokens {
			status := "active"
			if t.RevokedAt != nil {
				status = "revoked"
			}
			fmt.Printf("%s  %-20s  %s…  [%s]\n", t.ID, t.Name, t.Prefix, status)
		}
		return nil
	case "create":
		if len(args) < 2 {
			return fmt.Errorf("usage: pushpin tokens create <name>")
		}
		created, err := client.CreateToken(args[1])
		if err != nil {
			return err
		}
		fmt.Println(created.Token)
		if tool, err := sys.CopyToClipboard(created.Token); err == nil {
			fmt.Fprintf(os.Stderr, "(copied to clipboard via %s)\n", tool)
		}
		return nil
	case "revoke":
		if len(args) < 2 {
			return fmt.Errorf("usage: pushpin tokens revoke <id>")
		}
		if err := client.RevokeToken(args[1]); err != nil {
			return err
		}
		fmt.Printf("Revoked %s\n", args[1])
		return nil
	default:
		return fmt.Errorf("unknown tokens subcommand %q", sub)
	}
}

func runSiteCmd(client *api.Client, args []string) error {
	sub := "get"
	if len(args) > 0 {
		sub = args[0]
	}
	switch sub {
	case "get":
		site, err := client.GetSite()
		if err != nil {
			return err
		}
		enc := json.NewEncoder(os.Stdout)
		enc.SetIndent("", "  ")
		return enc.Encode(site)
	case "set":
		var title, desc, author string
		var hasTitle, hasDesc, hasAuthor bool
		fs := flag.NewFlagSet("site set", flag.ContinueOnError)
		fs.StringVar(&title, "title", "", "Site title")
		fs.StringVar(&desc, "description", "", "Site description")
		fs.StringVar(&author, "author", "", "Site author")
		if _, err := parseMixedArgs(fs, args[1:], map[string]bool{
			"title": true, "description": true, "author": true,
		}); err != nil {
			return err
		}
		fs.Visit(func(f *flag.Flag) {
			switch f.Name {
			case "title":
				hasTitle = true
			case "description":
				hasDesc = true
			case "author":
				hasAuthor = true
			}
		})
		patch := api.SitePatch{}
		if hasTitle {
			patch.Title = &title
		}
		if hasDesc {
			patch.Description = &desc
		}
		if hasAuthor {
			patch.Author = &author
		}
		updated, err := client.PatchSite(patch)
		if err != nil {
			return err
		}
		fmt.Printf("Updated site %q\n", updated.Title)
		return nil
	default:
		return fmt.Errorf("unknown site subcommand %q", sub)
	}
}

func runProfileCmd(cfg *config.Config, configPath string, args []string) error {
	sub := "list"
	if len(args) > 0 {
		sub = args[0]
	}
	switch sub {
	case "list":
		def := cfg.DefaultProfile
		if def == "" {
			def = "local"
		}
		for _, name := range config.ListProfiles(cfg) {
			marker := " "
			if name == def {
				marker = "*"
			}
			u := config.DefaultLocalURL
			if p, ok := cfg.Profiles[name]; ok && p.URL != "" {
				u = p.URL
			}
			fmt.Printf("%s %-12s %s\n", marker, name, u)
		}
		return nil
	case "add":
		var rawURL, tokenEnv, tokenCmd, token string
		fs := flag.NewFlagSet("profile add", flag.ContinueOnError)
		fs.StringVar(&rawURL, "url", "", "Blog base URL")
		fs.StringVar(&tokenEnv, "token-env", "", "Environment variable holding token")
		fs.StringVar(&tokenCmd, "token-cmd", "", "Shell command that prints token")
		fs.StringVar(&token, "token", "", "Static token (prefer --token-cmd or --token-env)")
		pos, err := parseMixedArgs(fs, args[1:], map[string]bool{
			"url": true, "token-env": true, "token-cmd": true, "token": true,
		})
		if err != nil {
			return err
		}
		if len(pos) < 1 || rawURL == "" {
			return fmt.Errorf("usage: pushpin profile add <name> --url <url> [--token-cmd ... | --token-env ...]")
		}
		cfg.Profiles[pos[0]] = config.Profile{
			URL:      strings.TrimRight(rawURL, "/"),
			TokenEnv: tokenEnv,
			TokenCmd: tokenCmd,
			Token:    token,
		}
		if err := config.Save(configPath, cfg); err != nil {
			return err
		}
		fmt.Printf("Saved profile %q\n", pos[0])
		return nil
	case "use":
		if len(args) < 2 {
			return fmt.Errorf("usage: pushpin profile use <name>")
		}
		name := args[1]
		if name != "local" {
			if _, ok := cfg.Profiles[name]; !ok {
				return fmt.Errorf("profile %q not found", name)
			}
		}
		cfg.DefaultProfile = name
		if err := config.Save(configPath, cfg); err != nil {
			return err
		}
		fmt.Printf("Default profile set to %q\n", name)
		return nil
	default:
		return fmt.Errorf("unknown profile subcommand %q", sub)
	}
}

func printUsage() {
	fmt.Print(`pushpin — TUI and CLI for your minimal Markdown blog

Usage:
  pushpin [global flags]                  Launch interactive TUI
  pushpin [global flags] <command> ...    Run CLI subcommand

Global flags:
  -p, --profile <name>    Profile to use (default from config or "local")
      --local             Target local dev profile (http://127.0.0.1:8790)
      --url <url>         Override blog URL
      --token <token>     Override Bearer token
      --token-cmd <cmd>   Shell command that outputs Bearer token
      --config <path>     Path to config.toml

Commands:
  post <file.md|->        Publish or update Markdown (auto-bundles local images)
  css [file.css|-]        Get, push, or clear site or per-post CSS (--post <slug>)
  list                    List posts (--visibility, --kind, --json)
  publish <idOrSlug>      Set post visibility to published
  unlist <idOrSlug>       Set post visibility to unlisted
  delete <idOrSlug>       Delete a post (--yes to skip prompt)
  tokens [list|create|revoke]  Manage named API tokens
  site [get|set]          Inspect or update site title/description/author
  profile [list|add|use]  Manage profiles in ~/.config/pushpin/config.toml
`)
}
