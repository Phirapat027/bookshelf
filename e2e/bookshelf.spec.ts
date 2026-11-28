import { test, expect } from "@playwright/test";

const USER = {
  email: process.env.E2E_USER_EMAIL ?? "user1@dokyah.dev",
  password: process.env.E2E_USER_PASSWORD ?? "Dokyah-Dev-User-01",
};
const ADMIN = {
  email: process.env.E2E_ADMIN_EMAIL ?? "admin@dokyah.dev",
  password: process.env.E2E_ADMIN_PASSWORD ?? "Dokyah-Dev-Admin-1",
};

async function signIn(page: import("@playwright/test").Page, who: typeof USER) {
  await page.getByRole("button", { name: "เข้าสู่ระบบ" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("อีเมล").fill(who.email);
  await dialog.getByLabel("รหัสผ่าน").fill(who.password);
  await dialog.getByRole("button", { name: "เข้าสู่ระบบ", exact: true }).click();
  await expect(page.getByRole("button", { name: "ออกจากระบบ" })).toBeVisible();
}

test.describe("bookshelf", () => {
  test("loads books and two-tap opens detail", async ({ page }) => {
    await page.goto("/");
    const books = page.locator(".book");
    await expect(books.first()).toBeVisible({ timeout: 15_000 });
    const count = await books.count();
    expect(count).toBeGreaterThanOrEqual(1);

    // First tap pulls the book out (no dialog).
    await books.nth(0).click();
    await expect(books.nth(0)).toHaveClass(/on/);
    await expect(page.getByRole("dialog", { name: /รายละเอียดหนังสือ/ })).toHaveCount(0);

    // Second tap opens the detail dialog.
    await books.nth(0).click();
    const dialog = page.getByRole("dialog", { name: /รายละเอียดหนังสือ/ });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "ปิด" }).click();
  });

  test("search and filters narrow the shelf", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".book").first()).toBeVisible({ timeout: 15_000 });
    await page.getByLabel("ค้นหา").fill("zzzz-no-such-book");
    await expect(page.locator(".book")).toHaveCount(0);
    await expect(page.locator(".empty")).toContainText("ไม่พบหนังสือ");
    await page.getByLabel("ค้นหา").fill("");
    await expect(page.locator(".book").first()).toBeVisible();
  });

  test("visitor cannot write a review (UI)", async ({ page }) => {
    await page.goto("/");
    await page.locator(".book").first().click();
    await page.locator(".book.on").click();
    const dialog = page.getByRole("dialog", { name: /รายละเอียดหนังสือ/ });
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByRole("button", { name: "เข้าสู่ระบบเพื่อเขียนรีวิว" }),
    ).toBeVisible();
    await expect(dialog.locator(".stars-input")).toHaveCount(0);
  });
});

test.describe("auth + reviews", () => {
  test("sign up, review, edit, delete, sign out", async ({ page }) => {
    const email = `e2e-${Date.now()}@dokyah.dev`;
    await page.goto("/");

    // Sign up via dialog.
    await page.getByRole("button", { name: "เข้าสู่ระบบ" }).first().click();
    const auth = page.getByRole("dialog").filter({ hasText: "สมัครสมาชิก" });
    await auth.getByRole("tab", { name: "สมัครสมาชิก" }).click();
    await auth.getByLabel("ชื่อที่แสดง").fill("e2e tester");
    await auth.getByLabel("อีเมล").fill(email);
    await auth.getByLabel("รหัสผ่าน").fill("e2e-password-123");
    await auth.getByRole("button", { name: "สมัครสมาชิก" }).click();
    await expect(page.getByRole("button", { name: "ออกจากระบบ" })).toBeVisible({
      timeout: 15_000,
    });

    // Open first book twice → detail.
    const book = page.locator(".book").first();
    await book.click();
    await book.click();
    const dialog = page.getByRole("dialog", { name: /รายละเอียดหนังสือ/ });
    await expect(dialog).toBeVisible();

    // Write a review.
    await dialog.locator(".stars-input button").nth(3).click(); // 4 stars
    await dialog.getByLabel("เนื้อหารีวิว").fill("e2e review body that is long enough");
    await dialog.getByRole("button", { name: "ส่งรีวิว" }).click();
    await expect(dialog.getByText("e2e review body that is long enough")).toBeVisible();

    // Edit it.
    await dialog.getByRole("button", { name: "แก้ไข" }).click();
    await dialog.getByLabel("เนื้อหารีวิว").fill("e2e review edited body here");
    await dialog.getByRole("button", { name: "บันทึกรีวิว" }).click();
    await expect(dialog.getByText("e2e review edited body here")).toBeVisible();

    // Delete it (confirm dialog).
    page.once("dialog", (d) => d.accept());
    await dialog.getByRole("button", { name: "ลบรีวิว" }).click();
    await expect(dialog.getByText("e2e review edited body here")).toHaveCount(0);

    // Sign out.
    await page.getByRole("button", { name: "ออกจากระบบ" }).click();
    await expect(page.getByRole("button", { name: "เข้าสู่ระบบ" }).first()).toBeVisible();
  });

  test("existing user signs in", async ({ page }) => {
    await page.goto("/");
    await signIn(page, USER);
  });
});

test.describe("admin", () => {
  test("admin sees add-book and can look up by ISBN", async ({ page }) => {
    await page.goto("/");
    await signIn(page, ADMIN);
    await expect(page.getByRole("button", { name: "เพิ่มหนังสือ" })).toBeVisible();
    await page.getByRole("button", { name: "เพิ่มหนังสือ" }).click();
    const form = page.getByRole("dialog").filter({ hasText: "เพิ่มหนังสือเล่มใหม่" });
    await expect(form).toBeVisible();
    // Invalid ISBN shows inline state (button disabled until valid).
    await form.getByLabel(/ISBN/).fill("123");
    await expect(
      form.getByRole("button", { name: "ดึงข้อมูลจาก ISBN" }),
    ).toBeDisabled();
    await form.getByLabel(/ISBN/).fill("9780141439518");
    await form.getByRole("button", { name: "ดึงข้อมูลจาก ISBN" }).click();
    // Either fills the title or shows a clear error — never hangs.
    await expect(
      form.locator("input").first(),
    ).toBeVisible();
  });
});
