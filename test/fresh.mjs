import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron } from "playwright";

const scratch = await mkdtemp(join(tmpdir(), "lan-projects-fresh-"));
let application;
try {
  const home = join(scratch, "home");
  await mkdir(home);
  application = await _electron.launch({
    args: ["--verify-window", "--user-data-dir=" + join(scratch, "profile")],
    executablePath: process.env.LAN_TEST_BINARY || join(process.cwd(),
      "dist/LAN Projects-darwin-arm64/LAN Projects.app/Contents/MacOS/LAN Projects"),
    env: { ...process.env, HOME: home },
  });
  const page = await application.firstWindow();
  await page.getByText("尚未配置", { exact: true }).waitFor();
  await page.getByText("请在连接设置中填写 SSH 地址和远端项目登记表。", { exact: true }).waitFor();
  assert.equal(await page.locator("#share-open").isDisabled(), true);
  await page.getByRole("button", { name: "连接设置", exact: true }).click();
  assert.equal(await page.locator("#ssh").inputValue(), "");
  assert.equal(await page.locator("#registry").inputValue(), "");
  console.log("Clean-profile first launch and connection setup verified.");
} finally {
  if (application) await application.close();
  await rm(scratch, { recursive: true, force: true });
}
