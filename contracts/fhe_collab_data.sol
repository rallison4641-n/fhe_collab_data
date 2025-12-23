pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract CollaborativeDataAnalytics is ZamaEthereumConfig {
    
    // Data structure for encrypted business information
    struct BusinessData {
        string name;                    // Business name identifier
        euint32 encryptedValue;         // Encrypted numerical value
        uint256 publicValue1;           // Public numerical value 1
        uint256 publicValue2;           // Public numerical value 2
        string description;             // Additional description
        address creator;                // Creator address
        uint256 timestamp;              // Creation timestamp
        uint32 decryptedValue;          // Decrypted value storage
        bool isVerified;                // Verification status flag
    }
    
    // Mapping for business data storage
    mapping(string => BusinessData) public businessData;
    
    // Array for tracking business IDs
    string[] public businessIds;
    
    // Events for data creation and verification
    event BusinessDataCreated(string indexed businessId, address indexed creator);
    event DecryptionVerified(string indexed businessId, uint32 decryptedValue);
    
    // Constructor with Zama configuration
    constructor() ZamaEthereumConfig() {
    }
    
    // Function to create new business data entry
    function createBusinessData(
        string calldata businessId,
        string calldata name,
        externalEuint32 encryptedValue,
        bytes calldata inputProof,
        uint256 publicValue1,
        uint256 publicValue2,
        string calldata description
    ) external {
        // Ensure business ID doesn't already exist
        require(bytes(businessData[businessId].name).length == 0, "Business data already exists");
        
        // Validate encrypted input
        require(FHE.isInitialized(FHE.fromExternal(encryptedValue, inputProof)), "Invalid encrypted input");
        
        // Create new business data entry
        businessData[businessId] = BusinessData({
            name: name,
            encryptedValue: FHE.fromExternal(encryptedValue, inputProof),
            publicValue1: publicValue1,
            publicValue2: publicValue2,
            description: description,
            creator: msg.sender,
            timestamp: block.timestamp,
            decryptedValue: 0,
            isVerified: false
        });
        
        // Set permissions for FHE operations
        FHE.allowThis(businessData[businessId].encryptedValue);
        FHE.makePubliclyDecryptable(businessData[businessId].encryptedValue);
        
        // Add to business IDs array
        businessIds.push(businessId);
        
        // Emit creation event
        emit BusinessDataCreated(businessId, msg.sender);
    }
    
    // Function to verify decryption of business data
    function verifyDecryption(
        string calldata businessId, 
        bytes memory abiEncodedClearValue,
        bytes memory decryptionProof
    ) external {
        // Ensure business data exists
        require(bytes(businessData[businessId].name).length > 0, "Business data does not exist");
        // Prevent duplicate verification
        require(!businessData[businessId].isVerified, "Data already verified");
        
        // Prepare ciphertext reference
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(businessData[businessId].encryptedValue);
        
        // Verify decryption proof
        FHE.checkSignatures(cts, abiEncodedClearValue, decryptionProof);
        
        // Decode and store decrypted value
        uint32 decodedValue = abi.decode(abiEncodedClearValue, (uint32));
        businessData[businessId].decryptedValue = decodedValue;
        businessData[businessId].isVerified = true;
        
        // Emit verification event
        emit DecryptionVerified(businessId, decodedValue);
    }
    
    // Getter for encrypted value
    function getEncryptedValue(string calldata businessId) external view returns (euint32) {
        require(bytes(businessData[businessId].name).length > 0, "Business data does not exist");
        return businessData[businessId].encryptedValue;
    }
    
    // Getter for business data details
    function getBusinessData(string calldata businessId) external view returns (
        string memory name,
        uint256 publicValue1,
        uint256 publicValue2,
        string memory description,
        address creator,
        uint256 timestamp,
        bool isVerified,
        uint32 decryptedValue
    ) {
        require(bytes(businessData[businessId].name).length > 0, "Business data does not exist");
        BusinessData storage data = businessData[businessId];
        
        return (
            data.name,
            data.publicValue1,
            data.publicValue2,
            data.description,
            data.creator,
            data.timestamp,
            data.isVerified,
            data.decryptedValue
        );
    }
    
    // Getter for all business IDs
    function getAllBusinessIds() external view returns (string[] memory) {
        return businessIds;
    }
    
    // Simple availability check
    function isAvailable() public pure returns (bool) {
        return true;
    }
}