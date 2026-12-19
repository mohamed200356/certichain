// CertiChain — démo locale en une commande (voir DEMARRER-DEMO.bat)
// Compile le contrat, le déploie sur une blockchain Hardhat en mémoire, puis sert l'application.
// Ni MetaMask, ni ETH de test, ni compte Pinata. Tout est remis à zéro à chaque lancement.
// Avec --metamask : sert l'application telle quelle (vrai réseau de test, vrai wallet, app/config.js).
const crypto = require("crypto");
const dgram = require("dgram");
const fs = require("fs");
const http = require("http");
const path = require("path");
const { exec } = require("child_process");
const { createRequire } = require("module");

const RACINE = path.join(__dirname, "..");
const APP = path.join(RACINE, "app");
process.env.HARDHAT_CONFIG = path.join(__dirname, "hardhat.config.js");
process.chdir(path.join(RACINE, "tests"));
const req = createRequire(path.join(RACINE, "tests", "package.json"));   // dépendances partagées avec tests/
const solc = req("solc");
const { ethers } = req("ethers");

const METAMASK = process.argv.includes("--metamask");
const PORT = Number(process.env.PORT) || (METAMASK ? 8300 : 8312);   // ports distincts : réglages du navigateur séparés
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".md": "text/plain; charset=utf-8" };
// Un téléphone du réseau local peut seulement lire ; les écritures sont réservées à ce PC
const LECTURE = new Set(["eth_call", "eth_chainId", "eth_getCode", "eth_blockNumber", "net_version"]);
const fichiers = new Map();   // CID -> PDF

function compiler() {
  const source = fs.readFileSync(path.join(RACINE, "contracts", "CertiChain.sol"), "utf8");
  const sortie = JSON.parse(solc.compile(JSON.stringify({
    language: "Solidity",
    sources: { "CertiChain.sol": { content: source } },
    settings: { outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } } }
  })));
  const erreurs = (sortie.errors || []).filter(e => e.severity === "error");
  if (erreurs.length) throw new Error(erreurs.map(e => e.formattedMessage).join("\n"));
  return sortie.contracts["CertiChain.sol"].CertiChain;
}

// Adresse de ce PC sur le réseau local (« connect » UDP n'envoie aucun paquet)
function ipLocale() {
  return new Promise(res => {
    const s = dgram.createSocket("udp4");
    const fin = ip => { try { s.close(); } catch { /* déjà fermé */ } res(ip); };
    s.on("error", () => fin("localhost"));
    s.connect(53, "8.8.8.8", () => fin(s.address().address));
  });
}

// CIDv1 (raw, sha2-256) du contenu
function calculerCid(octets) {
  const b = Buffer.concat([Buffer.from([1, 0x55, 0x12, 0x20]), crypto.createHash("sha256").update(octets).digest()]);
  let bits = "", s = "b";
  for (const o of b) bits += o.toString(2).padStart(8, "0");
  for (let i = 0; i < bits.length; i += 5) s += "abcdefghijklmnopqrstuvwxyz234567"[parseInt(bits.slice(i, i + 5).padEnd(5, "0"), 2)];
  return s;
}

function lireCorps(r) {
  return new Promise((res, rej) => {
    const morceaux = []; let taille = 0;
    r.on("data", m => { taille += m.length; if (taille > 20e6) { r.destroy(); rej(new Error("trop volumineux")); } else morceaux.push(m); });
    r.on("end", () => res(Buffer.concat(morceaux)));
    r.on("error", rej);
  });
}

const esc = s => String(s ?? "—").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// Serveur HTTP : routes de la démo d'abord, puis fichiers de app/
function servir(routes, ip, note) {
  let port = PORT;
  const serveur = http.createServer(async (r, w) => {
    const envoyer = (code, type, corps) => { w.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store" }); w.end(corps); return true; };
    try {
      const memeOrigine = !r.headers.origin || r.headers.origin === `http://${r.headers.host}`;
      const local = /^(::1|(::ffff:)?127\.)/.test(r.socket.remoteAddress || "")
        && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(r.headers.host || "") && memeOrigine;
      const chemin = decodeURIComponent(new URL(r.url, "http://x").pathname);
      if (await routes(r, chemin, local, envoyer, port)) return;
      if (r.method !== "GET") return envoyer(405, "text/plain", "Interdit");
      const f = path.join(APP, chemin === "/" ? "index.html" : chemin);
      if (!f.startsWith(APP + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return envoyer(404, "text/plain", "Introuvable");
      envoyer(200, TYPES[path.extname(f)] || "application/octet-stream", fs.readFileSync(f));
    } catch (e) {
      envoyer(400, "text/plain; charset=utf-8", "Requête invalide : " + e.message);
    }
  });
  const hote = METAMASK ? "127.0.0.1" : undefined;   // la démo écoute aussi le Wi-Fi, pour le QR code
  serveur.on("error", e => {
    if (e.code === "EADDRINUSE" && port < PORT + 10) return serveur.listen(++port, hote);
    console.error(e.message); process.exit(1);
  });
  serveur.on("listening", () => {
    const url = `http://localhost:${port}/`;
    console.log(`\n  CertiChain est prêt\n\n  Sur ce PC         : ${url}${METAMASK ? "" : `\n  Téléphone (Wi-Fi) : http://${ip}:${port}/`}\n  ${note}\n\n  Pour arrêter : fermez cette fenêtre (ou Ctrl+C).\n`);
    if (!process.argv.includes("--sans-navigateur")) {
      exec(process.platform === "win32" ? `start "" "${url}"` : process.platform === "darwin" ? `open "${url}"` : `xdg-open "${url}"`);
    }
  });
  serveur.listen(port, hote);
}

(async () => {
  console.log("Compilation du contrat...");
  const art = compiler();
  fs.writeFileSync(path.join(APP, "contrat.js"),
    `// Généré par demo/server.js à partir de contracts/CertiChain.sol (solc ${solc.version()})\nwindow.CONTRAT_COMPILE = { bytecode: "0x${art.evm.bytecode.object}" };\n`);
  if (METAMASK) return servir(async () => false, "localhost", "Déploiement       : onglet Configuration, « Déployer avec MetaMask »");
  const iface = new ethers.Interface(art.abi);
  const chaine = req("hardhat").network.provider;
  const signer = await new ethers.BrowserProvider(chaine).getSigner(0);
  const contrat = await new ethers.ContractFactory(art.abi, "0x" + art.evm.bytecode.object, signer)
    .deploy("Faculté des Sciences et Techniques");
  await contrat.waitForDeployment();
  const adresse = await contrat.getAddress();
  const [etab, etudiant] = await chaine.request({ method: "eth_accounts" });
  const ip = await ipLocale();

  async function rpc(q, local) {
    const rep = { jsonrpc: "2.0", id: q?.id ?? null };
    if (!local && !LECTURE.has(q?.method)) return { ...rep, error: { code: -32601, message: "Lecture seule depuis le réseau" } };
    try {
      return { ...rep, result: await chaine.request({ method: q.method, params: q.params || [] }) };
    } catch (e) {
      return { ...rep, error: { code: e.code ?? -32603, message: e.message, data: typeof e.data === "string" ? e.data : e.data?.data } };
    }
  }

  // Mini-explorateur : affiche les données réelles de la blockchain locale
  async function explorateur(type, valeur) {
    let lignes;
    if (type === "tx") {
      const t = await chaine.request({ method: "eth_getTransactionByHash", params: [valeur] });
      if (!t) return null;
      const recu = await chaine.request({ method: "eth_getTransactionReceipt", params: [valeur] });
      const appel = iface.parseTransaction({ data: t.input });
      lignes = [["Transaction", t.hash], ["Statut", recu.status === "0x1" ? "Succès" : "Échec"], ["Bloc", Number(t.blockNumber)],
        ["De", t.from], ["Vers", t.to], ["Gaz utilisé", Number(recu.gasUsed)], ["Fonction", appel?.name],
        ...(appel ? appel.fragment.inputs.map((p, i) => [p.name, appel.args[i]]) : [])];
    } else {
      const code = await chaine.request({ method: "eth_getCode", params: [valeur, "latest"] });
      lignes = [["Adresse", valeur], ["Type", code === "0x" ? "Compte" : "Contrat"], ["Taille du code", (code.length - 2) / 2 + " octets"],
        ...(valeur.toLowerCase() === adresse.toLowerCase() ? [["Diplômes délivrés", await contrat.nombreCertificats()]] : [])];
    }
    return `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Explorateur local</title>
<style>body{font:15px system-ui;max-width:900px;margin:40px auto;padding:0 16px}td{padding:8px;border-bottom:1px solid #ddd;word-break:break-all}td:first-child{font-weight:600;white-space:nowrap}</style>
<h2>Explorateur de la blockchain locale (démo)</h2><table>${lignes.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join("")}</table></html>`;
  }

  // Routes propres à la démo ; renvoie false si la requête concerne un fichier de l'application
  await servir(async (r, chemin, local, envoyer, port) => {
    if (r.method === "POST" && chemin === "/rpc") {
      const q = JSON.parse(await lireCorps(r));
      const rep = Array.isArray(q) ? await Promise.all(q.map(x => rpc(x, local))) : await rpc(q, local);
      return envoyer(200, "application/json", JSON.stringify(rep));
    }
    if (r.method === "POST" && chemin === "/ipfs") {
      if (!local) return envoyer(403, "text/plain", "Interdit");
      const octets = await lireCorps(r), cid = calculerCid(octets);
      fichiers.set(cid, octets);
      return envoyer(200, "application/json", JSON.stringify({ cid }));
    }
    if (chemin === "/config.js") {
      // Remplace app/config.js à la volée : le fichier du projet n'est pas modifié
      const reglages = { contrat: adresse, etab, etudiant, urlPublique: `http://${ip}:${port}/` };
      return envoyer(200, TYPES[".js"], `window.DEMO = ${JSON.stringify(reglages)};\n` + fs.readFileSync(path.join(__dirname, "client.js"), "utf8"));
    }
    if (chemin.startsWith("/ipfs/")) {
      const f = fichiers.get(chemin.slice(6));
      return f ? envoyer(200, "application/pdf", f) : envoyer(404, "text/plain", "CID inconnu");
    }
    const m = chemin.match(/^\/explorateur\/(tx|address)\/(0x[0-9a-fA-F]+)$/);
    if (m) {
      const page = await explorateur(m[1], m[2]);
      return page ? envoyer(200, TYPES[".html"], page) : envoyer(404, "text/plain", "Introuvable");
    }
    return false;
  }, ip, `Contrat           : ${adresse}`);
})().catch(e => { console.error("ERREUR :", e.message); process.exit(1); });
