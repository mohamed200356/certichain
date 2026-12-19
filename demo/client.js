// Servi à la place de app/config.js par demo/server.js (window.DEMO est ajouté en tête).
(() => {
  const D = window.DEMO;
  const surCePc = ["localhost", "127.0.0.1"].includes(location.hostname);

  // Wallet de démonstration : transmet les demandes à la blockchain locale, sans fenêtre de signature
  const wallet = {
    async request({ method, params }) {
      if (method === "eth_requestAccounts" || method === "eth_accounts") return surCePc ? [D.etab] : [];
      if (method === "wallet_switchEthereumChain") return null;
      const r = await fetch("/rpc", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params })
      });
      const j = await r.json();
      if (j.error) throw Object.assign(new Error(j.error.message), j.error);
      return j.result;
    }
  };

  window.CERTICHAIN = {
    reseau: "31337",
    contrat: D.contrat,
    urlPublique: D.urlPublique,
    passerelle: location.origin + "/ipfs/",
    wallet,
    reseaux: {
      "31337": {
        nom: "Blockchain locale (démo)",
        rpc: location.origin + "/rpc",
        explorer: location.origin + "/explorateur",
        hex: "0x7a69",
        devise: { name: "Ether", symbol: "ETH", decimals: 18 }
      }
    }
  };

  // Après le chargement de l'application : remplace Pinata et ajoute les raccourcis de démo
  document.addEventListener("DOMContentLoaded", () => {
    window.publierSurIpfs = async blob => {
      const r = await fetch("/ipfs", { method: "POST", body: blob });
      if (!r.ok) throw new Error("Stockage local indisponible.");
      return (await r.json()).cid;
    };
    window.liensIpfs = cid => `<a href="/ipfs/${esc(cid)}" target="_blank" rel="noopener">${esc(cid)}</a>`;
    const bandeau = window.majBandeau;
    window.majBandeau = () => {
      bandeau();
      if (!compte) $("btnConnect").textContent = "Connecter le wallet démo";
    };
    window.majBandeau();

    const info = document.createElement("div");
    info.style.cssText = "background:#fdf5e3;color:#7a5200;text-align:center;padding:7px 14px;font-size:13px";
    info.textContent = "Mode démo : vrai contrat sur une blockchain locale ; wallet et IPFS simulés sur ce PC.";
    document.body.prepend(info);

    $("carteDeploi").style.display = "none";   // contrat déjà déployé au lancement

    // Pinata n'est pas utilisé : le champ de la clé est masqué
    $("fJwt").value = "demo";
    $("fJwt").style.display = "none";
    document.querySelector('label[for="fJwt"]').style.display = "none";
    $("fJwt").nextElementSibling.textContent = "Mode démo : le PDF est stocké sur ce PC, avec un CID calculé à partir de son contenu.";

    const bouton = (id, texte, apres, action) => {
      const b = document.createElement("button");
      b.id = id; b.className = "btn ghost"; b.textContent = texte; b.onclick = action;
      apres.after(b);
      return b;
    };

    bouton("demoRemplir", "Remplir un exemple", $("btnGen"), () => {
      $("fNom").value = "Amina El Haddioui";
      $("fCne").value = "N137845021";
      $("fDiplome").value = "Master en Cybersécurité et Réseaux";
      $("fEtab").value = "Faculté des Sciences et Techniques";
      $("fMention").value = "Bien";
      $("fAnnee").value = 2026;
      $("fWallet").value = $("sWallet").value = D.etudiant;
    });

    // Copie identique à un caractère près : le dernier chiffre de l'année
    bouton("demoFalsifier", "Télécharger une copie falsifiée", $("btnDl"), async () => {
      if (!courant) { message("msgGen", "Générez d'abord un certificat.", "err"); return; }
      const octets = new Uint8Array(await courant.blob.arrayBuffer());
      const texte = new TextDecoder("latin1").decode(octets);
      const m = /Ann.e : \d{4}/.exec(texte);
      if (!m) { message("msgGen", "Année introuvable dans le PDF : copie non créée.", "err"); return; }
      const i = m.index + m[0].length - 1;
      octets[i] = octets[i] === 57 ? 48 : octets[i] + 1;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([octets], { type: "application/pdf" }));
      a.download = courant.refDiplome + "-FALSIFIE.pdf";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
  });
})();
