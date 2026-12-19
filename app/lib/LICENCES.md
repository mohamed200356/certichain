# Bibliothèques tierces embarquées

Copies locales, pour que la DApp fonctionne même si un CDN est bloqué (réseau d'école, pare-feu).
Si un fichier manque, `index.html` se rabat sur le CDN jsDelivr.

| Fichier | Bibliothèque | Version | Licence |
|---|---|---|---|
| `ethers.umd.min.js` | ethers.js — <https://github.com/ethers-io/ethers.js> | 6.13.4 | MIT |
| `jspdf.umd.min.js` | jsPDF — <https://github.com/parallax/jsPDF> | 2.5.2 | MIT |
| `qrcode.min.js` | node-qrcode — <https://github.com/soldair/node-qrcode> | 1.4.4 | MIT |

`qrcode` est figé en 1.4.4 : les versions 1.5.x ne publient plus de fichier navigateur
(`build/qrcode.min.js` renvoie une erreur 404 sur les CDN).
