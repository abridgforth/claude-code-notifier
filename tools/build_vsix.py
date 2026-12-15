"""Package the extension as a .vsix without Node.js.

A .vsix is a zip with [Content_Types].xml, extension.vsixmanifest and the
extension's files under extension/. Usage:

    python tools/build_vsix.py [--require-macos]

It includes the macOS helper app (bin/macos/NotifierForClaudeCode.app) when
tools/build_macos_helper.sh has built it on a Mac. Without it, the .vsix works
everywhere but shows VS Code's own pop-ups on macOS; --require-macos refuses to
build a release that way.
"""
import json
import pathlib
import sys
import urllib.parse
import zipfile
from xml.sax.saxutils import escape, quoteattr

ROOT = pathlib.Path(__file__).resolve().parent.parent
MAC_APP = "bin/macos/NotifierForClaudeCode.app"
FILES = [
    "package.json",
    "extension.js",
    "README.md",
    "CHANGELOG.md",
    "images/icon.png",
    "images/icon-256.png",
    "images/screenshot.png",
    "images/screenshot-linux.png",
]


def links(pkg):
    """The links, banner and Q&A setting the Marketplace page shows."""
    repo = pkg.get("repository", {}).get("url", "")
    props = []
    if repo:
        props.append(("Source", repo))
        if "github.com" in repo:
            props.append(("GitHub", repo))
    if pkg.get("bugs", {}).get("url"):
        props.append(("Support", pkg["bugs"]["url"]))
    if pkg.get("homepage"):
        props.append(("Learn", pkg["homepage"]))
    lines = [f'      <Property Id="Microsoft.VisualStudio.Services.Links.{k}" Value={quoteattr(v)} />' for k, v in props]
    # The listing's banner color, and Q&A sent to GitHub Issues, as vsce writes them.
    banner = pkg.get("galleryBanner", {})
    if banner.get("color"):
        lines.append(f'      <Property Id="Microsoft.VisualStudio.Services.Branding.Color" Value={quoteattr(banner["color"])} />')
    if banner.get("theme"):
        lines.append(f'      <Property Id="Microsoft.VisualStudio.Services.Branding.Theme" Value={quoteattr(banner["theme"])} />')
    qna = pkg.get("qna")
    if isinstance(qna, str) and qna.startswith("http"):
        lines.append(f'      <Property Id="Microsoft.VisualStudio.Services.CustomerQnALink" Value={quoteattr(qna)} />')
        lines.append('      <Property Id="Microsoft.VisualStudio.Services.EnableMarketplaceQnA" Value="false" />')
    return "\n".join(lines)


def manifest(pkg):
    kinds = ",".join(pkg.get("extensionKind", ["workspace"]))
    tags = ",".join(pkg.get("keywords", []))
    cats = ",".join(pkg.get("categories", []))
    return f"""<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011" xmlns:d="http://schemas.microsoft.com/developer/vsx-schema-design/2011">
  <Metadata>
    <Identity Language="en-US" Id={quoteattr(pkg["name"])} Version={quoteattr(pkg["version"])} Publisher={quoteattr(pkg["publisher"])} />
    <DisplayName>{escape(pkg["displayName"])}</DisplayName>
    <Description xml:space="preserve">{escape(pkg["description"])}</Description>
    <Tags>{escape(tags)}</Tags>
    <Categories>{escape(cats)}</Categories>
    <GalleryFlags>Public</GalleryFlags>
    <Properties>
      <Property Id="Microsoft.VisualStudio.Code.Engine" Value={quoteattr(pkg["engines"]["vscode"])} />
      <Property Id="Microsoft.VisualStudio.Code.ExtensionDependencies" Value="" />
      <Property Id="Microsoft.VisualStudio.Code.ExtensionPack" Value="" />
      <Property Id="Microsoft.VisualStudio.Code.ExtensionKind" Value={quoteattr(kinds)} />
      <Property Id="Microsoft.VisualStudio.Code.LocalizedLanguages" Value="" />
      <Property Id="Microsoft.VisualStudio.Services.GitHubFlavoredMarkdown" Value="true" />
{links(pkg)}
      <Property Id="Microsoft.VisualStudio.Services.Content.Pricing" Value="Free" />
    </Properties>
    <License>extension/LICENSE.txt</License>
    <Icon>extension/{pkg["icon"]}</Icon>
  </Metadata>
  <Installation>
    <InstallationTarget Id="Microsoft.VisualStudio.Code" />
  </Installation>
  <Dependencies />
  <Assets>
    <Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true" />
    <Asset Type="Microsoft.VisualStudio.Services.Content.Details" Path="extension/README.md" Addressable="true" />
    <Asset Type="Microsoft.VisualStudio.Services.Content.Changelog" Path="extension/CHANGELOG.md" Addressable="true" />
    <Asset Type="Microsoft.VisualStudio.Services.Content.License" Path="extension/LICENSE.txt" Addressable="true" />
    <Asset Type="Microsoft.VisualStudio.Services.Icons.Default" Path="extension/{pkg["icon"]}" Addressable="true" />
  </Assets>
</PackageManifest>
"""


CONTENT_TYPES = {
    ".vsixmanifest": "text/xml",
    ".json": "application/json",
    ".js": "application/javascript",
    ".md": "text/markdown",
    ".png": "image/png",
    ".txt": "text/plain",
    ".plist": "application/xml",
}


def content_types(names):
    """Every part needs a content type: by extension, or one by one for the
    macOS helper's files that have none (its executable, CodeResources)."""
    lines = ['<?xml version="1.0" encoding="utf-8"?>',
             '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">']
    exts = dict(CONTENT_TYPES)
    for n in names:
        ext = pathlib.PurePosixPath(n).suffix
        if ext:
            exts.setdefault(ext, "application/octet-stream")
    lines += [f'  <Default Extension={quoteattr(e)} ContentType={quoteattr(t)} />' for e, t in exts.items()]
    for n in names:
        if not pathlib.PurePosixPath(n).suffix:
            part = "/" + urllib.parse.quote(n)
            lines.append(f'  <Override PartName={quoteattr(part)} ContentType="application/octet-stream" />')
    lines.append("</Types>")
    return "\n".join(lines) + "\n"


def entries():
    """(source file, path in the .vsix, executable) for everything shipped."""
    out = [(ROOT / f, "extension/" + f, False) for f in FILES]
    out.append((ROOT / "LICENSE", "extension/LICENSE.txt", False))
    app = ROOT / MAC_APP
    if app.is_dir():
        for f in sorted(p for p in app.rglob("*") if p.is_file()):
            rel = f.relative_to(ROOT).as_posix()
            out.append((f, "extension/" + rel, "/Contents/MacOS/" in rel))
    return out


def main():
    pkg = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
    files = entries()
    has_mac = any(name.startswith("extension/" + MAC_APP + "/") for _, name, _ in files)
    if not has_mac:
        if "--require-macos" in sys.argv:
            sys.exit(f"{MAC_APP} is missing: build it on a Mac with tools/build_macos_helper.sh")
        print(f"note: no {MAC_APP}, so this .vsix shows VS Code's own pop-ups on macOS", file=sys.stderr)
    out = ROOT / "dist" / f"{pkg['name']}-{pkg['version']}.vsix"
    out.parent.mkdir(exist_ok=True)
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", content_types([name for _, name, _ in files]))
        z.writestr("extension.vsixmanifest", manifest(pkg))
        for src, name, executable in files:
            # Unix permissions, so VS Code unpacks the macOS helper as executable.
            info = zipfile.ZipInfo.from_file(src, name)
            info.create_system = 3
            info.external_attr = (0o100755 if executable else 0o100644) << 16
            info.compress_type = zipfile.ZIP_DEFLATED
            z.writestr(info, src.read_bytes())
    print(out)


if __name__ == "__main__":
    main()
