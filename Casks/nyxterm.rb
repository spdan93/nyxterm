cask "nyxterm" do
  arch arm: "arm64", intel: "x64"

  version "0.1.0"
  sha256 arm:   "47944e5c224385b9010a948be946c17e62c2b314de6b0ae3c393d91d912b6271",
         intel: "8c5f474a7bbe01e108bb253fffac94760472b1fcd1204c4932b6451e80863410"

  url "https://github.com/spdan93/nyxterm/releases/download/v#{version}/NyxTerm-darwin-#{arch}-#{version}.dmg"
  name "NyxTerm"
  desc "Terminal with project explorer, Git and dashboards for development teams"
  homepage "https://github.com/spdan93/nyxterm"

  depends_on macos: ">= :catalina"

  app "NyxTerm.app"

  # the build is ad-hoc signed, not notarized: without this Gatekeeper refuses to open it
  postflight do
    system_command "/usr/bin/xattr", args: ["-cr", "#{appdir}/NyxTerm.app"]
  end

  zap trash: [
    "~/.config/nyxterm",
    "~/Library/Application Support/nyxterm",
    "~/Library/Caches/nyxterm",
    "~/Library/Preferences/com.nodyx.nyxterm.plist",
    "~/Library/Saved Application State/com.nodyx.nyxterm.savedState",
  ]
end
