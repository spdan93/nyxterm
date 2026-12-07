cask "nyxterm" do
  arch arm: "arm64", intel: "x64"

  version "0.2.2"
  sha256 arm:   "81d74c012c06d6329abeeda7ecb37d7ba1540e8460f30d3df4a47f91419acc06",
         intel: "6db89685b574b8106cb51f61ff3d6b50d798cb3edc6e9d0a051f68a3926243db"

  url "https://github.com/spdan93/nyxterm/releases/download/v#{version}/NyxTerm-darwin-#{arch}-#{version}.dmg"
  name "NyxTerm"
  desc "Terminal with project explorer, Git and dashboards for development teams"
  homepage "https://github.com/spdan93/nyxterm"

  depends_on macos: :monterey

  app "NyxTerm.app"

  # the build is ad-hoc signed, not notarized: without this Gatekeeper refuses to open it
  # Homebrew 7 replaced Ruby postflight blocks with declared steps; {{appdir}} is expanded by brew itself
  postflight_steps do
    run "/usr/bin/xattr", args: ["-cr", "{{appdir}}/NyxTerm.app"]
  end

  zap trash: [
    "~/.config/nyxterm",
    "~/Library/Application Support/nyxterm",
    "~/Library/Caches/nyxterm",
    "~/Library/Preferences/com.nodyx.nyxterm.plist",
    "~/Library/Saved Application State/com.nodyx.nyxterm.savedState",
    "~/Library/Services/NyxTerm.workflow",
  ]
end
