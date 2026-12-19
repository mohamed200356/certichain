// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title  CertiChain
 * @notice Registre décentralisé de délivrance, de vérification et de révocation
 *         de diplômes et certificats numériques.
 *
 * @dev    Principe : le document PDF n'est JAMAIS stocké on-chain (trop coûteux).
 *         Seules deux informations sont enregistrées :
 *           1. l'empreinte Keccak-256 du fichier PDF  -> preuve d'intégrité
 *           2. le CID IPFS du fichier                 -> disponibilité du document
 *
 *         Un diplôme est donc authentique si, et seulement si, l'empreinte
 *         recalculée à partir du fichier présenté existe dans ce registre
 *         et n'a pas été révoquée.
 *
 *         Deux canaux de vérification sont possibles :
 *           - par fichier    : verifier(keccak256(pdf))
 *           - par référence  : verifierParReference("CC-2026-XXXXXXXX")
 *             (référence imprimée sur le diplôme et encodée dans son QR code)
 *
 *         Compile avec les réglages par défaut de Remix (sans optimiseur,
 *         sans viaIR). Testé avec solc 0.8.20 et 0.8.24.
 *
 * @custom:reseau ZKsync Era Testnet (Ethereum L2, chainId 312), successeur de
 *                ZKsync Era Sepolia (chainId 300, arrêté le 11/12/2026).
 *                Repli possible : Ethereum Sepolia (chainId 11155111).
 */
contract CertiChain {
    // ---------------------------------------------------------------------
    //  Types
    // ---------------------------------------------------------------------

    /// @notice Résultat possible d'une vérification.
    enum Statut {
        Introuvable, // 0 - aucune trace du document : faux ou jamais délivré
        Authentique, // 1 - document délivré par l'établissement et toujours valide
        Revoque      // 2 - document délivré puis annulé par l'établissement
    }

    struct Certificat {
        bytes32 empreinte;       // keccak256 du fichier PDF
        string  refDiplome;      // référence lisible imprimée sur le diplôme
        string  cid;             // CID IPFS du fichier PDF
        string  nomEtudiant;
        string  intitule;        // intitulé du diplôme
        string  mention;
        uint16  annee;           // année universitaire d'obtention
        address etudiant;        // wallet du titulaire (peut être address(0))
        uint64  dateDelivrance;  // timestamp
        uint64  dateRevocation;  // timestamp (0 si non révoqué)
        string  motifRevocation;
        bool    revoque;
        bool    existe;
    }

    // ---------------------------------------------------------------------
    //  Stockage
    // ---------------------------------------------------------------------

    /// @notice Nom de l'établissement émetteur.
    string public nomEtablissement;

    /// @notice Seule adresse habilitée à délivrer et à révoquer.
    address public etablissement;

    mapping(bytes32 => Certificat) private _certificats;      // empreinte => certificat
    mapping(bytes32 => bytes32)    private _refVersEmpreinte; // hash(ref) => empreinte
    mapping(address => bytes32[])  private _parEtudiant;      // wallet    => empreintes
    bytes32[] private _empreintes;                            // index global

    // ---------------------------------------------------------------------
    //  Événements
    // ---------------------------------------------------------------------

    event CertificatDelivre(
        bytes32 indexed empreinte,
        address indexed etudiant,
        string refDiplome,
        string cid,
        uint64 date
    );

    event CertificatRevoque(bytes32 indexed empreinte, string motif, uint64 date);

    event EtablissementTransfere(address indexed ancien, address indexed nouveau);

    // ---------------------------------------------------------------------
    //  Erreurs
    // ---------------------------------------------------------------------

    error NonAutorise();
    error EmpreinteNulle();
    error ReferenceVide();
    error DejaDelivre();
    error ReferenceDejaUtilisee();
    error Inconnu();
    error DejaRevoque();
    error AdresseNulle();

    // ---------------------------------------------------------------------
    //  Modificateur
    // ---------------------------------------------------------------------

    modifier seulEtablissement() {
        if (msg.sender != etablissement) revert NonAutorise();
        _;
    }

    // ---------------------------------------------------------------------
    //  Constructeur
    // ---------------------------------------------------------------------

    /// @param _nomEtablissement Nom affiché de l'établissement émetteur.
    constructor(string memory _nomEtablissement) {
        etablissement = msg.sender;
        nomEtablissement = _nomEtablissement;
    }

    // ---------------------------------------------------------------------
    //  Écriture : réservée à l'établissement
    // ---------------------------------------------------------------------

    /**
     * @notice Délivre un certificat en ancrant son empreinte sur la blockchain.
     * @dev    Les chaînes sont passées en `memory` (1 emplacement de pile chacune,
     *         contre 2 en `calldata`) et le certificat est écrit champ par champ.
     *         Ces deux choix évitent l'erreur « Stack too deep » du compilateur
     *         sans avoir à activer viaIR.
     * @param empreinte   keccak256 du fichier PDF généré.
     * @param refDiplome  Référence lisible imprimée sur le diplôme (unique).
     * @param cid         CID IPFS du fichier PDF ("" si non publié).
     * @param nomEtudiant Nom complet du titulaire.
     * @param intitule    Intitulé du diplôme.
     * @param mention     Mention obtenue.
     * @param annee       Année d'obtention.
     * @param etudiant    Wallet du titulaire (address(0) accepté).
     */
    function delivrer(
        bytes32 empreinte,
        string memory refDiplome,
        string memory cid,
        string memory nomEtudiant,
        string memory intitule,
        string memory mention,
        uint16 annee,
        address etudiant
    ) external seulEtablissement {
        if (empreinte == bytes32(0)) revert EmpreinteNulle();
        if (bytes(refDiplome).length == 0) revert ReferenceVide();
        if (_certificats[empreinte].existe) revert DejaDelivre();

        bytes32 cleRef = keccak256(bytes(refDiplome));
        if (_refVersEmpreinte[cleRef] != bytes32(0)) revert ReferenceDejaUtilisee();

        Certificat storage c = _certificats[empreinte];
        c.empreinte      = empreinte;
        c.refDiplome     = refDiplome;
        c.cid            = cid;
        c.nomEtudiant    = nomEtudiant;
        c.intitule       = intitule;
        c.mention        = mention;
        c.annee          = annee;
        c.etudiant       = etudiant;
        c.dateDelivrance = uint64(block.timestamp);
        c.existe         = true;

        _refVersEmpreinte[cleRef] = empreinte;
        _empreintes.push(empreinte);
        if (etudiant != address(0)) {
            _parEtudiant[etudiant].push(empreinte);
        }

        emit CertificatDelivre(empreinte, etudiant, refDiplome, cid, uint64(block.timestamp));
    }

    /**
     * @notice Révoque un certificat frauduleux, erroné ou annulé.
     * @dev    L'enregistrement n'est jamais supprimé : la révocation est
     *         elle-même une information opposable et horodatée.
     */
    function revoquer(bytes32 empreinte, string memory motif)
        external
        seulEtablissement
    {
        Certificat storage c = _certificats[empreinte];
        if (!c.existe) revert Inconnu();
        if (c.revoque) revert DejaRevoque();

        c.revoque = true;
        c.dateRevocation = uint64(block.timestamp);
        c.motifRevocation = motif;

        emit CertificatRevoque(empreinte, motif, uint64(block.timestamp));
    }

    /// @notice Transfère les droits d'émission (changement de responsable).
    function transfererEtablissement(address nouveau) external seulEtablissement {
        if (nouveau == address(0)) revert AdresseNulle();
        address ancien = etablissement;
        etablissement = nouveau;
        emit EtablissementTransfere(ancien, nouveau);
    }

    // ---------------------------------------------------------------------
    //  Lecture : ouverte à tous, gratuite
    // ---------------------------------------------------------------------

    /**
     * @notice Vérifie un diplôme à partir de l'empreinte de son fichier.
     * @return statut     Introuvable, Authentique ou Revoque.
     * @return certificat Les données enregistrées (vides si introuvable).
     */
    function verifier(bytes32 empreinte)
        external
        view
        returns (Statut statut, Certificat memory certificat)
    {
        certificat = _certificats[empreinte];
        statut = _statut(certificat);
    }

    /**
     * @notice Vérifie un diplôme à partir de la référence imprimée dessus
     *         (canal utilisé par le QR code).
     */
    function verifierParReference(string memory refDiplome)
        external
        view
        returns (Statut statut, Certificat memory certificat)
    {
        certificat = _certificats[_refVersEmpreinte[keccak256(bytes(refDiplome))]];
        statut = _statut(certificat);
    }

    /// @notice Liste les empreintes des diplômes détenus par un wallet.
    function mesCertificats(address etudiant)
        external
        view
        returns (bytes32[] memory)
    {
        return _parEtudiant[etudiant];
    }

    /// @notice Nombre total de certificats délivrés par l'établissement.
    function nombreCertificats() external view returns (uint256) {
        return _empreintes.length;
    }

    /// @notice Empreinte située à l'index donné du registre global.
    function empreinteALIndex(uint256 index) external view returns (bytes32) {
        return _empreintes[index];
    }

    // ---------------------------------------------------------------------
    //  Interne
    // ---------------------------------------------------------------------

    function _statut(Certificat memory c) private pure returns (Statut) {
        if (!c.existe) return Statut.Introuvable;
        if (c.revoque) return Statut.Revoque;
        return Statut.Authentique;
    }
}
