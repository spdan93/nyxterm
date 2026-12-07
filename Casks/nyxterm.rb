cask "nyxterm" do
  arch arm: "arm64", intel: "x64"

  version "0.2.1"
  sha256 arm:   "8b7e6f7aa50541fbd6b47f40096d8cc46e9d8e25824e0c754efbfff88435ea3f",
         intel: "1bfea189d9d81ce74f4e861d5480bb79c4e71e8b501997046b7ea57dcc1ab46a"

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
