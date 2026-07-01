import fs from "fs";
import path from "path";
import ejs from "ejs";
import puppeteer, { Browser, LaunchOptions } from "puppeteer";
import logger from "../utils/logger";
import { AppError } from "../utils/errors";

/**
 * PdfService — the generic PDF-generation battery (Puppeteer + EJS).
 *
 * Renders an EJS HTML template to a PDF Buffer via headless Chromium. It is
 * deliberately domain-neutral: `render("receipt", data)` produces the generic
 * Transaction receipt, but any HTML template under the templates dir works.
 *
 * Templates resolve from ONE directory: `dist/templates` in a built app, falling
 * back to `src/templates` in dev/tests. No multi-path fallback hacks.
 */

/** The single resolved templates directory (dist first, then src). */
function resolveTemplatesDir(): string {
  const candidates = [
    path.join(__dirname, "..", "..", "dist", "templates"),
    path.join(__dirname, "..", "templates"),
  ];
  const found = candidates.find((dir) => fs.existsSync(dir));
  return found ?? candidates[candidates.length - 1];
}

const TEMPLATES_DIR = resolveTemplatesDir();

export class PdfService {
  /**
   * Render a `.ejs` template to a PDF Buffer.
   *
   * @param template Template name without extension (e.g. "receipt").
   * @param data     Data passed to the EJS template.
   */
  static async render(
    template: string,
    data: Record<string, unknown> = {},
  ): Promise<Buffer> {
    const filePath = path.join(TEMPLATES_DIR, `${template}.ejs`);
    if (!fs.existsSync(filePath)) {
      throw new AppError(`PDF template not found: ${template}`, 500);
    }

    const html = await ejs.renderFile(filePath, data, { async: true });

    let browser: Browser | null = null;
    try {
      browser = await puppeteer.launch(PdfService.launchOptions());
      const page = await browser.newPage();
      await page.setContent(html, { waitUntil: "load" });
      const pdf = await page.pdf({
        format: "A4",
        printBackground: true,
        margin: { top: "20mm", bottom: "20mm", left: "16mm", right: "16mm" },
      });
      return Buffer.from(pdf);
    } catch (err) {
      logger.error(
        `PDF render failed for template "${template}": ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      throw new AppError("Failed to generate PDF", 500);
    } finally {
      if (browser) {
        await browser.close();
      }
    }
  }

  /** Chromium launch options — honors PUPPETEER_EXECUTABLE_PATH when set. */
  private static launchOptions(): LaunchOptions {
    const options: LaunchOptions = {
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
    };
    if (process.env.PUPPETEER_EXECUTABLE_PATH) {
      options.executablePath = process.env.PUPPETEER_EXECUTABLE_PATH;
    }
    return options;
  }
}

export default PdfService;
