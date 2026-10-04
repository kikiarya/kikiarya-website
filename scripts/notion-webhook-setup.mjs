import { generateKeyPairSync, privateDecrypt } from "node:crypto";
import { mkdir, writeFile, readFile } from "node:fs/promises";
const directory = ".notion-setup";
if (process.argv[2] === "generate") {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });
  await mkdir(directory, { recursive: true });
  await writeFile(`${directory}/private.pem`, privateKey, { flag: "wx", mode: 0o600 });
  await writeFile(`${directory}/public.txt`, Buffer.from(publicKey).toString("base64"), { flag: "wx" });
  console.log(`Set NOTION_SETUP_PUBLIC_KEY from ${directory}/public.txt. Keep private.pem local.`);
} else if (process.argv[2] === "decrypt") {
  const sealed = (await readFile(`${directory}/challenge.txt`, "utf8")).trim().replace(/^NOTION_VERIFICATION_ENCRYPTED=/, "");
  const token = privateDecrypt({ key: await readFile(`${directory}/private.pem`), oaepHash: "sha256" }, Buffer.from(sealed, "base64"));
  await writeFile(`${directory}/verification-token.txt`, token, { mode: 0o600 });
  console.log(`Use ${directory}/verification-token.txt in Notion verification and NOTION_WEBHOOK_SECRET; remove NOTION_SETUP_PUBLIC_KEY afterward.`);
} else { console.error("Usage: node scripts/notion-webhook-setup.mjs generate|decrypt"); process.exitCode = 1; }
