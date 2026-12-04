// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title DiplomaRegistry
/// @notice Universitet diplomlarini Sepolia tarmog'ida ro'yxatga olish va tekshirish.
///         Faqat egasi (universitet akkaunti) diplom kirita oladi va bekor qila oladi,
///         tekshirish esa hamma uchun ochiq va bepul (view funksiyalar).
contract DiplomaRegistry {
    struct Diploma {
        string studentName;     // Talabaning F.I.Sh.
        string degree;          // Daraja: Bakalavr / Magistr
        string specialty;       // Ta'lim yo'nalishi / mutaxassislik
        string diplomaNumber;   // Diplom raqami (normallashtirilgan)
        uint16 graduationYear;  // Bitirgan yili
        bytes32 documentHash;   // Diplom PDF faylining SHA-256 xeshi (ixtiyoriy)
        uint64 issuedAt;        // Blokcheynga kiritilgan vaqt (unix)
        bool revoked;           // Bekor qilinganmi
        string revokeReason;    // Bekor qilish sababi
    }

    address public owner;
    string public universityName;

    bytes32[] private _ids;
    mapping(bytes32 => Diploma) private _diplomas;

    event DiplomaIssued(bytes32 indexed id, string diplomaNumber, string studentName, bytes32 documentHash);
    event DiplomaRevoked(bytes32 indexed id, string reason);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    error NotOwner();
    error EmptyField();
    error AlreadyExists(bytes32 id);
    error NotFound(bytes32 id);
    error AlreadyRevoked(bytes32 id);
    error ZeroAddress();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    constructor(string memory universityName_) {
        owner = msg.sender;
        universityName = universityName_;
        emit OwnershipTransferred(address(0), msg.sender);
    }

    /// @notice Diplom identifikatori = keccak256(diplom raqami)
    function computeId(string memory diplomaNumber) public pure returns (bytes32) {
        return keccak256(bytes(diplomaNumber));
    }

    function issueDiploma(
        string calldata studentName,
        string calldata degree,
        string calldata specialty,
        string calldata diplomaNumber,
        uint16 graduationYear,
        bytes32 documentHash
    ) external onlyOwner returns (bytes32 id) {
        if (bytes(studentName).length == 0 || bytes(diplomaNumber).length == 0) revert EmptyField();
        id = keccak256(bytes(diplomaNumber));
        if (_diplomas[id].issuedAt != 0) revert AlreadyExists(id);

        _diplomas[id] = Diploma({
            studentName: studentName,
            degree: degree,
            specialty: specialty,
            diplomaNumber: diplomaNumber,
            graduationYear: graduationYear,
            documentHash: documentHash,
            issuedAt: uint64(block.timestamp),
            revoked: false,
            revokeReason: ""
        });
        _ids.push(id);

        emit DiplomaIssued(id, diplomaNumber, studentName, documentHash);
    }

    function revokeDiploma(bytes32 id, string calldata reason) external onlyOwner {
        Diploma storage d = _diplomas[id];
        if (d.issuedAt == 0) revert NotFound(id);
        if (d.revoked) revert AlreadyRevoked(id);
        d.revoked = true;
        d.revokeReason = reason;
        emit DiplomaRevoked(id, reason);
    }

    function getDiploma(bytes32 id) external view returns (Diploma memory diploma, bool exists) {
        diploma = _diplomas[id];
        exists = diploma.issuedAt != 0;
    }

    function totalDiplomas() external view returns (uint256) {
        return _ids.length;
    }

    function diplomaIdAt(uint256 index) external view returns (bytes32) {
        return _ids[index];
    }

    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert ZeroAddress();
        emit OwnershipTransferred(owner, newOwner);
        owner = newOwner;
    }
}
