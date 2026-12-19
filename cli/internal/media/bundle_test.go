package media

import (
	"os"
	"path/filepath"
	"testing"
)

func TestScanLocalMedia(t *testing.T) {
	dir := t.TempDir()
	assetsDir := filepath.Join(dir, "assets")
	if err := os.MkdirAll(assetsDir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(assetsDir, "photo.webp"), []byte("webpdata"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "diagram.png"), []byte("pngdata"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(assetsDir, "clip.mp4"), []byte("mp4data"), 0o644); err != nil {
		t.Fatal(err)
	}

	md := `# Hello

![Photo](./assets/photo.webp "My photo")
![Duplicate](assets/photo.webp)
<img src="diagram.png" alt="Diagram">
<video controls><source src="./assets/clip.mp4" type="video/mp4"></video>
![Remote](https://example.com/pic.png)
![AlreadyHosted](/media/abcdef.png)
![DataURI](data:image/png;base64,AAA)
![Missing](assets/missing.jpg)
`

	files, missing, err := ScanLocalMedia(md, dir)
	if err != nil {
		t.Fatalf("ScanLocalMedia failed: %v", err)
	}

	if len(files) != 3 {
		t.Fatalf("expected 3 local files, got %d: %+v", len(files), files)
	}
	if files[0].FieldName != "assets/photo.webp" || string(files[0].Data) != "webpdata" {
		t.Fatalf("unexpected first file: %+v", files[0])
	}
	if files[1].FieldName != "diagram.png" || string(files[1].Data) != "pngdata" {
		t.Fatalf("unexpected second file: %+v", files[1])
	}
	if files[2].FieldName != "assets/clip.mp4" || string(files[2].Data) != "mp4data" {
		t.Fatalf("unexpected third file: %+v", files[2])
	}

	if len(missing) != 1 || missing[0] != "assets/missing.jpg" {
		t.Fatalf("expected [assets/missing.jpg] missing, got %v", missing)
	}
}
