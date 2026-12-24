import { mime } from "../../aws/reports/limits.js";
import { visualLines } from "./markers.js";

const endpoint = import.meta.env?.VITE_REPORT_API || "";
const auth = () => globalThis.mausamReportAuth?.getAccessToken?.();
export function cloudAvailable(access) {
  return (
    globalThis.location?.protocol === "https:" &&
    /^https:\/\/[a-z0-9-]+\.execute-api\.[a-z0-9-]+\.amazonaws\.com\/?$/i.test(
      endpoint,
    ) &&
    (access
      ? access.canReport && typeof access.reportToken === "function"
      : !import.meta.env?.VITE_ACCOUNT_ISSUER &&
        typeof globalThis.mausamReportAuth?.getAccessToken === "function")
  );
}
export function cloudClient(
  base = endpoint,
  getToken = auth,
  request = globalThis.fetch,
) {
  async function api(path, method, signal, body) {
    const token = await getToken();
    if (!token) throw Error();
    const response = await request(
      base.replace(/\/$/, "") + "/reports" + path,
      {
        method,
        body: body && JSON.stringify(body),
        signal,
        redirect: "error",
        credentials: "omit",
        cache: "no-store",
        referrerPolicy: "no-referrer",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
      },
    );
    if (!response.ok) throw Error();
    return response.json();
  }
  async function remove(id) {
    if (
      (await api("/" + id, "DELETE", AbortSignal.timeout(12000)))?.deleted !==
      true
    )
      throw Error();
  }
  async function run(
    file,
    kind,
    { signal, stage, consent, onTicket, pageCount },
  ) {
    if (consent !== true || !base) throw Error();
    stage("Reading document · preparing private upload");
    const digest = await crypto.subtle.digest(
      "SHA-256",
      await file.arrayBuffer(),
    );
    const checksum = btoa(String.fromCharCode(...new Uint8Array(digest)));
    signal.throwIfAborted();
    const { id, upload } = await api("", "POST", signal, {
      kind,
      size: file.size,
      checksum,
      consent: true,
    });
    if (!/^[a-f0-9-]{36}$/.test(id)) throw Error();
    onTicket(id);
    try {
      const target = new URL(upload);
      if (
        target.protocol !== "https:" ||
        !/^[-a-z0-9.]+\.s3[.-][a-z0-9-]+\.amazonaws\.com$/.test(target.hostname)
      )
        throw Error();
      stage("Uploading to private S3");
      const response = await request(upload, {
        signal,
        body: file,
        method: "PUT",
        redirect: "error",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        headers: {
          "Content-Type": mime[kind],
          "If-None-Match": "*",
          "x-amz-checksum-sha256": checksum,
        },
      });
      if (!response.ok) throw Error();
      await api("/" + id + "/start", "POST", signal);
      stage("Extracting text · AWS Textract");
      for (let i = 0; i < 45; i++) {
        await new Promise((resolve) =>
          setTimeout(resolve, Math.min(5000, 1500 + 250 * i)),
        );
        signal.throwIfAborted();
        const result = await api("/" + id, "GET", signal);
        if (result.status === "processing") continue;
        if (result.status !== "complete" || !Array.isArray(result.lines))
          throw Error();
        if (
          !Number.isInteger(pageCount) ||
          pageCount < 1 ||
          pageCount > 10 ||
          result.pageCount !== pageCount ||
          result.lines.some(
            (l) =>
              !Number.isInteger(l.page) || l.page < 1 || l.page > pageCount,
          )
        )
          throw Error();
        const pages = Array.from({ length: pageCount }, (_, i) => i + 1);
        const lines = pages.flatMap((page) =>
          visualLines(
            result.lines.filter((l) => l.page === page),
            "AWS Textract",
            page,
          ),
        );
        return {
          source: "AWS Textract",
          lines,
          pages: pages.map((page) => ({ page, source: "AWS Textract" })),
        };
      }
      throw Error();
    } finally {
      try {
        await remove(id);
        onTicket(null);
      } catch {
        /* Keep the deletion control available. */
      }
    }
  }
  return { run, remove };
}
