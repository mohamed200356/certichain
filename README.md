# CertiChain — Gestion et vérification décentralisées de diplômes numériques

Mini-projet 3 du module *Blockchain Technology*.
DApp qui permet à un établissement universitaire de **délivrer**, **publier** et **révoquer** des
diplômes numériques, et à n'importe qui d'en **vérifier l'authenticité** en quelques secondes,
sans compte et sans wallet.

> Contrat : 33 tests automatisés réussis (`tests/`). Application : scénario complet testé de bout
> en bout dans Chrome contre le contrat réel (43 vérifications), y compris depuis un téléphone.

---

## Démarrage rapide (Windows)

Seul prérequis : [Node.js](https://nodejs.org) LTS. Le premier lancement installe les dépendances (Internet requis).

| Double-clic sur | Usage |
|---|---|
| `DEMARRER-DEMO.bat` | Démo locale : vrai contrat sur une blockchain en mémoire, wallet et IPFS simulés. Ni MetaMask, ni ETH, ni Pinata. Données remises à zéro à chaque lancement. |
| `DEMARRER-METAMASK.bat` | Vrai réseau de test avec MetaMask. Configuration → *Déployer avec MetaMask*, puis copier l'adresse obtenue dans `app/config.js`. |

Autres systèmes : `npm ci` dans `tests/`, puis `node demo/server.js` (ajouter `--metamask` pour le second mode).

En démo locale, *Remplir un exemple* complète le formulaire et *Télécharger une copie falsifiée* change un seul
caractère du PDF (étape 5 du scénario). Pour scanner le QR code, le téléphone doit être sur le même Wi-Fi que le PC
et Node.js autorisé dans le pare-feu Windows ; depuis le réseau, l'accès est en lecture seule.

---

## 1. Le problème traité

Un diplôme PDF se falsifie en dix minutes avec un éditeur gratuit. Côté recruteur, la vérification
suppose aujourd'hui d'écrire à l'établissement et d'attendre une réponse qui vient rarement.
CertiChain remplace cette confiance institutionnelle lente par une **preuve cryptographique
instantanée**.

## 2. Principe retenu

Le fichier PDF n'est **jamais** écrit sur la blockchain : quelques centaines de kilo-octets on-chain
coûteraient cher, et une donnée inscrite sur une chaîne publique est indélébile.

Le registre enregistre deux informations clés :

| Donnée | Rôle |
|---|---|
| Empreinte **Keccak-256** du PDF (32 octets) | preuve d'**intégrité** — un seul octet modifié change l'empreinte |
| **CID IPFS** du fichier | preuve de **disponibilité** — le document authentique reste téléchargeable |

> Un diplôme est authentique si, et seulement si, l'empreinte recalculée à partir du fichier présenté
> existe dans le registre et n'a pas été révoquée.

### Chaîne de traitement

```
Saisie  →  PDF + QR  →  Keccak-256  →  IPFS (Pinata)  →  ZKsync Era (L2)
                                                               │
                        Recruteur : PDF déposé → Keccak-256 ───┘  comparaison
```

### Deux canaux de vérification

1. **Par fichier** — le recruteur dépose le PDF ; l'application recalcule l'empreinte et interroge
   le contrat. Toute modification du document est détectée.
2. **Par référence** — chaque diplôme porte une référence (`CC-2026-A3F91B07`) imprimée dessus et
   encodée dans son QR code. Elle retrouve l'enregistrement et redonne le fichier authentique depuis IPFS.

La référence est tirée au sort **avant** la génération du PDF, puis imprimée dedans : c'est ce qui
permet d'avoir un QR code dans un document dont on hache ensuite le contenu, sans dépendance
circulaire.

## 3. Rôles

| Rôle | Capacités | Wallet requis |
|---|---|---|
| Établissement | délivrer, révoquer, transférer les droits | oui (adresse qui a déployé le contrat) |
| Étudiant | consulter ses diplômes, partager un lien ou un QR code | facultatif |
| Recruteur | vérifier un diplôme | **non** — la lecture est publique et gratuite |

## 4. Réseau et technologies

**Réseau : ZKsync Era Testnet (chainId 312)**, rollup ZK ancré sur Ethereum Sepolia. Le sujet
prévoyait ZKsync Era Sepolia (chainId 300) : ce réseau a été arrêté le 11 décembre 2026 et remplacé
officiellement par le chainId 312. Repli possible : Ethereum Sepolia (chainId 11155111), sans
modifier le code.

ZKsync Era exécute le bytecode EVM standard grâce à son interpréteur EVM : le contrat se compile et
se déploie avec Remix et MetaMask, sans plugin ni compilateur spécifique.

Solidity 0.8.24 · Remix IDE · MetaMask · ZKsync Era (L2) · Ethers.js v6 · IPFS / Pinata ·
Keccak-256 · jsPDF · QRCode.js

## 5. Structure du dépôt

```
certichain/
├── contracts/
│   └── CertiChain.sol      contrat Solidity commenté
├── app/
│   ├── index.html          DApp (3 espaces : établissement, étudiant, recruteur)
│   ├── config.js           registre officiel : réseau + adresse du contrat
│   └── lib/                ethers, jsPDF, QRCode en copie locale (repli CDN)
├── demo/                   serveur de la démo locale
├── DEMARRER-DEMO.bat       démo locale en un clic
├── DEMARRER-METAMASK.bat   vrai réseau de test avec MetaMask
├── tests/
│   ├── run-tests.js        33 tests automatisés du contrat
│   ├── hardhat.config.js
│   └── package.json
└── README.md
```

## 6. Déploiement, en bref

1. **MetaMask** — ajouter ZKsync Era Testnet :

   | Champ | Valeur |
   |---|---|
   | RPC | `https://rpc.zksync-era-testnet.zksync.dev` |
   | Chain ID | `312` |
   | Devise | ETH |
   | Explorateur | `https://block-explorer.zksync-era-testnet.zksync.dev` |

   L'onglet **Configuration** de l'application propose aussi « Ajouter le réseau à MetaMask ».
2. **ETH de test** — obtenir de l'ETH sur Ethereum Sepolia (faucet), puis le transférer vers le
   chainId 312 par le pont officiel : `https://portal.zksync.io/?network=era-testnet`.
   0,02 ETH suffisent largement.
3. **Compiler** — Remix, compilateur **0.8.24**, réglages par défaut (sans optimiseur). Ne pas
   laisser Remix sur Solidity 0.9.x, qui refuse le `pragma ^0.8.20`.
4. **Déployer** — Deploy & run → *Injected Provider – MetaMask* (Remix affiche « Custom (312)
   network ») → paramètre `"Faculté des Sciences et Techniques"` (avec les guillemets) → Deploy.
   Copier l'adresse du contrat.
5. **IPFS** — créer une clé API sur pinata.cloud (Admin, ou au minimum écriture sur les fichiers)
   et coller son JWT dans l'onglet Établissement. L'application utilise l'API v3 de Pinata et se
   rabat sur `pinFileToIPFS` si la clé n'a que les droits historiques.
6. **Mise en ligne** — publier le dépôt sur GitHub Pages (Settings → Pages → branche `main`,
   dossier `/ (root)`), puis renseigner `app/config.js` :

   ```javascript
   window.CERTICHAIN = {
     reseau: "312",
     contrat: "0x...adresse du contrat...",
     urlPublique: "https://VOTRE-COMPTE.github.io/certichain/app/"
   };
   ```

   `config.js` désigne le registre officiel : un recruteur qui scanne le QR code depuis son
   téléphone n'a rien à configurer. Les réglages saisis dans l'onglet Configuration ne valent que
   pour le navigateur qui les a saisis.

En local : `cd app && python3 -m http.server 8000`, puis `http://localhost:8000`.

## 7. Tests

```bash
cd tests
npm install
npm test
```

Le script compile `CertiChain.sol` avec solc 0.8.24 **et les réglages par défaut de Remix**,
le déploie sur un réseau Hardhat en mémoire (chainId 312), puis vérifie :

- délivrance, vérification par empreinte et par référence, espace étudiant ;
- détection d'un fichier modifié et d'une référence inconnue ;
- les 8 erreurs personnalisées (`NonAutorise`, `DejaDelivre`, `ReferenceDejaUtilisee`,
  `EmpreinteNulle`, `ReferenceVide`, `Inconnu`, `DejaRevoque`, `AdresseNulle`) ;
- révocation (motif, date, double révocation refusée) et transfert des droits.

Gaz mesuré : déploiement ≈ 2,03 M · `delivrer` ≈ 418 000 · `revoquer` ≈ 79 000.

## 8. Scénario de démonstration (5 minutes)

| | Action | Ce que le jury doit retenir |
|---|---|---|
| 1 | Établissement : remplir le formulaire, *Générer le certificat* | le PDF et son empreinte Keccak-256 apparaissent |
| 2 | *Publier sur IPFS* | le CID s'affiche, le fichier est accessible publiquement |
| 3 | *Signer et délivrer* | transaction visible sur l'explorateur ZKsync |
| 4 | Recruteur : déposer le PDF téléchargé | verdict **Diplôme authentique** |
| 5 | Déposer une copie modifiée d'un seul caractère | verdict **Document non reconnu** — moment clé |
| 6 | Le jury scanne le QR code avec son téléphone | verdict sur un téléphone, sans wallet ni configuration |
| 7 | Étudiant : saisir le wallet | diplôme listé avec son QR code partageable |
| 8 | Révoquer, puis revérifier | verdict **Diplôme révoqué**, avec motif et horodatage |

Préparez l'étape 5 à l'avance : gardez l'original et une copie modifiée.

## 9. Questions probables du jury

**Pourquoi ne pas stocker le PDF sur la blockchain ?**
Coût et permanence : une donnée on-chain ne s'efface jamais. L'empreinte suffit à prouver
l'intégrité ; IPFS assure la disponibilité.

**Le réseau du sujet n'existe plus ?**
ZKsync Era Sepolia (chainId 300) a été arrêté le 11/12/2026 et remplacé par ZKsync Era Testnet
(chainId 312), lui aussi sur Ethereum Sepolia. Le projet a été migré ; l'application rebascule
automatiquement les anciens réglages.

**Que se passe-t-il si le fichier disparaît d'IPFS ?**
La preuve subsiste : tout détenteur du PDF peut en recalculer l'empreinte. IPFS apporte le confort,
pas la sécurité. Le *pinning* Pinata garantit la persistance.

**Pourquoi un Layer 2 plutôt qu'Ethereum ?**
Une université délivre des milliers de diplômes par an, à environ 418 000 unités de gaz chacun. Sur
ZKsync, les transactions sont regroupées et prouvées sur Ethereum par une preuve à divulgation nulle
de connaissance : même sécurité finale, coût bien plus faible.

**Et si deux diplômes avaient la même empreinte ?**
Une collision Keccak-256 est hors de portée (2²⁵⁶ valeurs possibles). Le contrat refuse malgré tout
toute empreinte déjà enregistrée.

**Qu'est-ce qui empêche un faux établissement d'émettre des diplômes ?**
Au niveau du contrat, rien : la blockchain prouve *qui* a signé, pas la légitimité du signataire.
La confiance vient de l'adresse officielle, publiée par l'établissement sur son site (`config.js`) ;
l'application signale tout registre différent. Piste : un registre national d'adresses accréditées.

**Et un QR code qui pointerait vers un faux site ?**
Le QR code n'est qu'un raccourci. La vérification qui fait foi passe par le site officiel de
l'établissement : dépôt du fichier ou saisie de la référence. Le verdict affiche le registre consulté
et le lien vers l'explorateur.

**Des données personnelles sur une chaîne publique ?**
Nom, intitulé et mention sont lisibles par tous : limite assumée du prototype, en tension avec le
principe de minimisation de la loi n° 09-08 (CNDP) et du RGPD. En production, on n'inscrirait que
l'empreinte et on chiffrerait le PDF.

**Pourquoi pas des Verifiable Credentials (W3C) ?**
Les VC protègent mieux la vie privée (divulgation sélective), mais leur révocation repose sur une
liste hébergée quelque part. L'ancrage public rend la révocation opposable et vérifiable sans
interroger l'émetteur. Le sujet imposait Solidity, un L2 et IPFS.

**Pourquoi révoquer au lieu de supprimer ?**
La révocation est elle-même une information opposable et horodatée. L'effacer reviendrait à réécrire
l'histoire, ce qu'une blockchain refuse par construction.

## 10. Limites assumées et pistes d'extension

- **Confidentialité** : n'inscrire que l'empreinte et chiffrer le PDF (AES-256-GCM) avant IPFS.
- **Légitimité de l'émetteur** : registre national d'adresses d'établissements accréditées.
- **Clé Pinata** : en production, un serveur intermédiaire la garderait hors du navigateur.
- **Preuve à divulgation nulle** : prouver « ce candidat détient un master » sans révéler son nom.
- **Délivrance par lots** : une transaction pour une promotion entière.

## 11. Journal des corrections (14/12/2026)

| Problème | Correction |
|---|---|
| Le contrat ne compilait pas : `reference` est un mot réservé de Solidity | champ et paramètres renommés `refDiplome` |
| « Stack too deep » dans `delivrer` avec les réglages par défaut de Remix | chaînes en `memory`, écriture champ par champ, événement allégé |
| Réseau 300 arrêté ; son RPC sert désormais le chainId 312 | passage au chainId 312, migration automatique des réglages |
| `qrcode@1.5.4/build/qrcode.min.js` n'existe pas sur le CDN : PDF sans QR, espace étudiant en erreur | `qrcode@1.4.4`, bibliothèques copiées dans `app/lib/` |
| Erreurs du contrat jamais traduites : l'ABI ne déclarait pas les `error` | erreurs déclarées et décodées en messages clairs |
| Boucle de demandes MetaMask si l'utilisateur refusait le changement de réseau | une seule demande ; un refus est affiché |
| Rechargement de page à chaque changement de réseau, perte du diplôme en cours | plus de rechargement |
| Données on-chain insérées sans échappement dans la page | échappement systématique |
| Adresse du contrat connue du seul navigateur de l'établissement : QR inutilisable ailleurs | registre officiel dans `config.js` |
| Clés Pinata récentes non gérées | API v3 (réseau public), repli `pinFileToIPFS` |

## 12. Pour le CV

> **CertiChain — DApp de certification de diplômes sur blockchain**
> Conception et développement d'une application décentralisée de délivrance, de vérification et de
> révocation de diplômes numériques. Smart contract Solidity déployé sur ZKsync Era (Ethereum L2),
> stockage décentralisé IPFS, contrôle d'intégrité par empreinte Keccak-256, interface web
> multi-rôles en Ethers.js v6 et MetaMask, vérification par fichier ou QR code sans wallet.
> Suite de 33 tests automatisés.

**Compétences démontrées** — Solidity et contrôle d'accès · architecture Layer 2 · stockage
décentralisé · fonctions de hachage cryptographique · intégration Web3 côté client · tests
automatisés · conception produit multi-rôles.
