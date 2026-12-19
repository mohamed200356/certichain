// Tests automatisés de CertiChain
// 1. compile contracts/CertiChain.sol avec solc 0.8.24 et les réglages par défaut de Remix
//    (sans optimiseur, sans viaIR) : prouve que le contrat compile tel quel dans Remix ;
// 2. le déploie sur un réseau Hardhat en mémoire (chainId 312, comme ZKsync Era Testnet) ;
// 3. vérifie chaque fonction, chaque événement et chaque cas de refus.
//
// Utilisation : npm install, puis npm test
const fs = require("fs");
const path = require("path");
const solc = require("solc");
const { ethers } = require("ethers");
const hre = require("hardhat");

// ------------------------------------------------------------------ compilation
const source = fs.readFileSync(path.join(__dirname, "..", "contracts", "CertiChain.sol"), "utf8");
const sortie = JSON.parse(solc.compile(JSON.stringify({
  language: "Solidity",
  sources: { "CertiChain.sol": { content: source } },
  settings: {
    optimizer: { enabled: false },
    outputSelection: { "*": { "*": ["abi", "evm.bytecode.object", "evm.deployedBytecode.object"] } }
  }
})));
const messages = sortie.errors || [];
for (const m of messages) console.log(`[${m.severity}] ${m.formattedMessage}`);
if (messages.some(m => m.severity === "error")) { console.log("ÉCHEC DE COMPILATION"); process.exit(1); }
const art = sortie.contracts["CertiChain.sol"].CertiChain;
const taille = art.evm.deployedBytecode.object.length / 2;

// ------------------------------------------------------------------ outils
let reussis = 0, echoues = 0;
function ok(cond, libelle) {
  if (cond) reussis++; else echoues++;
  console.log(`  ${cond ? "OK   " : "ÉCHEC"}  ${libelle}`);
}
const IFACE = new ethers.Interface(art.abi);
function nomErreur(e) {
  if (e?.revert?.name) return e.revert.name;
  const candidats = [e?.data, e?.info?.error?.data, e?.error?.data, ...(String(e?.message || "").match(/0x[0-9a-fA-F]{8,}/g) || [])];
  for (const d of candidats) {
    if (typeof d !== "string" || !d.startsWith("0x")) continue;
    try { const p = IFACE.parseError(d); if (p) return p.name; } catch { /* sélecteur inconnu */ }
  }
  return e?.shortMessage || String(e);
}
async function refuse(promesse, erreur, libelle) {
  try {
    const tx = await promesse;
    if (tx?.wait) await tx.wait();
    ok(false, `${libelle} (aucun refus)`);
  } catch (e) {
    const nom = nomErreur(e);
    ok(nom === erreur, `${libelle} -> ${erreur}` + (nom === erreur ? "" : ` [obtenu : ${nom}]`));
  }
}
const H = s => ethers.keccak256(ethers.toUtf8Bytes(s));

// ------------------------------------------------------------------ scénario
(async () => {
  console.log(`Compilation : ${solc.version()}, sans optimiseur ni viaIR -> OK, ${messages.length} message(s), ${taille} octets (limite 24 576)\n`);
  const provider = new ethers.BrowserProvider(hre.network.provider);
  const [etab, intrus, etudiant, repreneur] = await Promise.all([0, 1, 2, 3].map(i => provider.getSigner(i)));
  const [aEtab, aIntrus, aEtudiant, aRepreneur] = await Promise.all([etab, intrus, etudiant, repreneur].map(s => s.getAddress()));
  const gaz = {};

  console.log("Déploiement");
  const c = await new ethers.ContractFactory(art.abi, "0x" + art.evm.bytecode.object, etab).deploy("Faculté des Sciences et Techniques");
  gaz.deploiement = (await c.deploymentTransaction().wait()).gasUsed;
  ok((await provider.getNetwork()).chainId === 312n, "réseau local en chainId 312");
  ok(await c.nomEtablissement() === "Faculté des Sciences et Techniques", "nom de l'établissement (accents conservés)");
  ok(await c.etablissement() === aEtab, "le déployeur devient l'établissement");
  ok(await c.nombreCertificats() === 0n, "registre vide au départ");

  console.log("\nDélivrance et vérification");
  const h1 = H("diplome-1.pdf"), ref1 = "CC-2026-A3F91B07", cid1 = "bafkreigh2akiscaildcqabsyg3dfr6chu3fgpregiymsck7e7aqa4s52zy";
  const r1 = await (await c.delivrer(h1, ref1, cid1, "Amina El Haddioui", "Master en Cybersécurité et Réseaux", "Bien", 2026, aEtudiant)).wait();
  gaz.delivrer = r1.gasUsed;
  const ev = r1.logs.map(l => c.interface.parseLog(l)).find(l => l?.name === "CertificatDelivre");
  ok(ev && ev.args.empreinte === h1 && ev.args.etudiant === aEtudiant && ev.args.refDiplome === ref1 && ev.args.cid === cid1,
     "événement CertificatDelivre (empreinte, étudiant, référence, CID)");
  let [s, cert] = await c.verifier(h1);
  ok(Number(s) === 1, "verifier(empreinte) -> Authentique");
  ok(cert.nomEtudiant === "Amina El Haddioui" && cert.intitule === "Master en Cybersécurité et Réseaux" && cert.mention === "Bien"
     && cert.annee === 2026n && cert.refDiplome === ref1 && cert.cid === cid1 && cert.etudiant === aEtudiant,
     "toutes les données relues à l'identique");
  ok(cert.dateDelivrance > 0n && cert.dateRevocation === 0n, "date de délivrance posée, aucune date de révocation");
  [s, cert] = await c.verifierParReference(ref1);
  ok(Number(s) === 1 && cert.empreinte === h1, "verifierParReference(référence du QR code) -> Authentique");
  [s, cert] = await c.verifier(H("diplome-1.pdf modifié"));
  ok(Number(s) === 0 && !cert.existe, "fichier modifié -> Introuvable");
  [s] = await c.verifierParReference("CC-2026-00000000");
  ok(Number(s) === 0, "référence inconnue -> Introuvable");
  const mes = await c.mesCertificats(aEtudiant);
  ok(mes.length === 1 && mes[0] === h1, "mesCertificats(étudiant) -> son diplôme");
  ok((await c.mesCertificats(aIntrus)).length === 0, "mesCertificats(autre wallet) -> aucun");

  console.log("\nRègles et contrôle d'accès");
  await refuse(c.connect(intrus).delivrer(H("faux"), "CC-2026-FAUX0001", "", "Faux", "Faux", "Bien", 2026, aIntrus), "NonAutorise", "délivrance par un wallet non autorisé");
  await refuse(c.delivrer(h1, "CC-2026-AUTRE001", "", "X", "Y", "Bien", 2026, ethers.ZeroAddress), "DejaDelivre", "même empreinte délivrée deux fois");
  await refuse(c.delivrer(H("diplome-2"), ref1, "", "X", "Y", "Bien", 2026, ethers.ZeroAddress), "ReferenceDejaUtilisee", "référence réutilisée");
  await refuse(c.delivrer(ethers.ZeroHash, "CC-2026-ZERO0001", "", "X", "Y", "Bien", 2026, ethers.ZeroAddress), "EmpreinteNulle", "empreinte nulle");
  await refuse(c.delivrer(H("diplome-3"), "", "", "X", "Y", "Bien", 2026, ethers.ZeroAddress), "ReferenceVide", "référence vide");
  const h2 = H("diplome-2.pdf"), ref2 = "CC-2026-0B1C2D3E";
  await (await c.delivrer(h2, ref2, "", "Youssef Benali", "Licence en Informatique", "Très bien", 2025, ethers.ZeroAddress)).wait();
  [s, cert] = await c.verifierParReference(ref2);
  ok(Number(s) === 1 && cert.cid === "" && cert.etudiant === ethers.ZeroAddress, "délivrance sans IPFS ni wallet étudiant acceptée");
  ok((await c.mesCertificats(ethers.ZeroAddress)).length === 0, "address(0) n'accumule aucun diplôme");
  ok(await c.nombreCertificats() === 2n && await c.empreinteALIndex(0) === h1 && await c.empreinteALIndex(1) === h2, "registre global cohérent");

  console.log("\nRévocation");
  await refuse(c.connect(intrus).revoquer(h1, "tentative"), "NonAutorise", "révocation par un wallet non autorisé");
  await refuse(c.revoquer(H("inconnu"), "x"), "Inconnu", "révocation d'un diplôme inexistant");
  const rr = await (await c.revoquer(h1, "Fraude constatée")).wait();
  gaz.revoquer = rr.gasUsed;
  const evR = rr.logs.map(l => c.interface.parseLog(l)).find(l => l?.name === "CertificatRevoque");
  ok(evR && evR.args.empreinte === h1 && evR.args.motif === "Fraude constatée", "événement CertificatRevoque (empreinte, motif)");
  [s, cert] = await c.verifier(h1);
  ok(Number(s) === 2 && cert.revoque && cert.motifRevocation === "Fraude constatée" && cert.dateRevocation > 0n, "après révocation -> Révoqué, motif et date conservés");
  [s] = await c.verifierParReference(ref1);
  ok(Number(s) === 2, "verifierParReference après révocation -> Révoqué");
  await refuse(c.revoquer(h1, "encore"), "DejaRevoque", "double révocation");
  ok(await c.nombreCertificats() === 2n, "la révocation ne supprime rien");

  console.log("\nTransfert des droits");
  await refuse(c.transfererEtablissement(ethers.ZeroAddress), "AdresseNulle", "transfert vers address(0)");
  await refuse(c.connect(intrus).transfererEtablissement(aIntrus), "NonAutorise", "transfert par un wallet non autorisé");
  const rt = await (await c.transfererEtablissement(aRepreneur)).wait();
  const evT = rt.logs.map(l => c.interface.parseLog(l)).find(l => l?.name === "EtablissementTransfere");
  ok(evT && evT.args.ancien === aEtab && evT.args.nouveau === aRepreneur && await c.etablissement() === aRepreneur, "événement EtablissementTransfere + nouvelle adresse autorisée");
  await refuse(c.delivrer(H("apres"), "CC-2026-APRES001", "", "X", "Y", "Bien", 2026, ethers.ZeroAddress), "NonAutorise", "l'ancien responsable perd ses droits");
  await (await c.connect(repreneur).delivrer(H("apres"), "CC-2026-APRES001", "", "X", "Y", "Bien", 2026, ethers.ZeroAddress)).wait();
  ok(await c.nombreCertificats() === 3n, "le nouveau responsable peut délivrer");

  console.log(`\n${reussis} réussis, ${echoues} échoués`);
  console.log(`Gaz mesuré (EVM) : déploiement ${gaz.deploiement} · delivrer ${gaz.delivrer} · revoquer ${gaz.revoquer}`);
  process.exit(echoues ? 1 : 0);
})().catch(e => { console.error("ERREUR", e); process.exit(2); });
