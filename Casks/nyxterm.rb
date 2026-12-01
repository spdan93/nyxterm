cask "nyxterm" do
  arch arm: "arm64", intel: "x64"

  version "0.1.1"
  sha256 arm:   "144c61112a44ba03c91c0f88b10f32a9d62002f1867d813cbcd27204432c737f",
         intel: "b5e9b6e1fb66fcd94a31b89affeadcb6dfca52c0e15ba65c1ba15ad392f6ca44"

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
