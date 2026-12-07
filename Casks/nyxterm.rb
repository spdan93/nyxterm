cask "nyxterm" do
  arch arm: "arm64", intel: "x64"

  version "0.2.0"
  sha256 arm:   "cd1d35a8c9264486dcf9568277adbc7ee68686be68350d350838692b52376899",
         intel: "0a14546d3d3e9c402ae2063b6d7dc2a0bff11bee0e9ebb3cfca07135188ed0c0"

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
