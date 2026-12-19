/*
 * CertiChain — registre officiel de l'établissement
 *
 * À compléter UNE FOIS, après le déploiement du contrat
 * (Remix → Deploy & run transactions → Deployed Contracts → icône « copier l'adresse »).
 *
 * Ces valeurs servent à tout visiteur qui n'a rien configuré, en particulier un recruteur
 * qui scanne le QR code du diplôme depuis son téléphone.
 * L'onglet Configuration de l'application permet de les remplacer dans un navigateur donné.
 */
window.CERTICHAIN = {
  reseau: "312",       // "312" = ZKsync Era Testnet (L2) · "11155111" = Ethereum Sepolia (repli)
  contrat: "0x6e91C863CdF9F80cb59937500B42bf73fe2873cD",         // adresse du contrat déployé, ex. "0x5FbDB2315678afecb367f032d93F642f64180aa3"
  urlPublique: "https://mohamed200356.github.io/certichain/app/"      // adresse publique de l'application, ex. "https://moncompte.github.io/certichain/app/"
};
