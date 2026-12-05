#!/usr/bin/env node
// Encrypts plain subject files so the questions can't be read from the public repo.
//
// Usage:  QUIZ_PASSWORD='...' node tools/lock.js <plain-subjects-folder> [out-folder]
//
// <plain-subjects-folder> holds the readable files (each calls addSubject({...questions})).
// Keep that folder OUT of this repo. Every file is encrypted with the same password and
// written to out-folder (default: subjects/). Re-run this after editing any questions.
const fs = require("fs"), path = require("path"), vm = require("vm"), crypto = require("crypto");

const [src, out = path.join(__dirname, "..", "subjects")] = process.argv.slice(2);
const password = process.env.QUIZ_PASSWORD;
if (!src || !password) {
  console.error("Usage: QUIZ_PASSWORD='...' node tools/lock.js <plain-subjects-folder> [out-folder]");
  process.exit(1);
}
const ITER = 250000; // must match ITER in app.js
// Reuse the current salt when there is one, so students who ticked "Keep me unlocked" stay unlocked.
const old = fs.existsSync(out) && fs.readdirSync(out).find((f) => f.endsWith(".js"));
const oldSalt = old && (fs.readFileSync(path.join(out, old), "utf8").match(/"salt":\s*"([^"]+)"/) || [])[1];
const salt = oldSalt ? Buffer.from(oldSalt, "base64") : crypto.randomBytes(16);
const key = crypto.pbkdf2Sync(password, salt, ITER, 32, "sha256");

for (const file of fs.readdirSync(src).filter((f) => f.endsWith(".js"))) {
  let subject;
  vm.runInNewContext(fs.readFileSync(path.join(src, file), "utf8"), { addSubject: (s) => (subject = s) });
  const { questions, ...meta } = subject;
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key, iv);
  // Gzip before encrypting: about half the download size (the browser unzips after decrypting).
  const zipped = require("zlib").gzipSync(JSON.stringify(questions), { level: 9 });
  const data = Buffer.concat([c.update(zipped), c.final(), c.getAuthTag()]);
  meta.count = questions.length;
  meta.locked = { salt: salt.toString("base64"), iv: iv.toString("base64"), z: "gzip", data: data.toString("base64") };
  fs.writeFileSync(path.join(out, file),
    "// Encrypted question bank, made by tools/lock.js. Edit the plain copy, then re-run the tool.\n" +
    "addSubject(" + JSON.stringify(meta, null, 1) + ");\n");
  console.log(`Locked ${file}: ${questions.length} questions`);
}
