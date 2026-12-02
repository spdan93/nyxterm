cask "nyxterm" do
  arch arm: "arm64", intel: "x64"

  version "0.1.3"
  sha256 arm:   "02e713297fe840979369675347b504c8546261177198237de56051a7d34a16dd",
         intel: "9e3e0e70041bac3583fcc93be838e117e710eaa42647fbda27da74e343c1dc28"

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
  ]
end
