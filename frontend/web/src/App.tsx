import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-src';

interface BusinessData {
  id: string;
  name: string;
  encryptedValue: string;
  publicValue1: number;
  publicValue2: number;
  description: string;
  creator: string;
  timestamp: number;
  isVerified: boolean;
  decryptedValue: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [businessData, setBusinessData] = useState<BusinessData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingData, setCreatingData] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending", 
    message: "" 
  });
  const [newData, setNewData] = useState({ 
    id: "", 
    name: "", 
    value: "", 
    publicValue1: "", 
    publicValue2: "", 
    description: "" 
  });
  const [selectedData, setSelectedData] = useState<BusinessData | null>(null);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterVerified, setFilterVerified] = useState(false);
  const [operationHistory, setOperationHistory] = useState<{action: string, timestamp: number, data: string}[]>([]);
  const [stats, setStats] = useState({ total: 0, verified: 0, averageValue: 0 });

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting } = useEncrypt();
  const { verifyDecryption, isDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected || isInitialized || fhevmInitializing) return;
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };
    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };
    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        setBusinessData([]);
        return;
      }
      
      const businessIds = await contract.getAllBusinessIds();
      const dataList: BusinessData[] = [];
      
      for (const businessId of businessIds) {
        try {
          const data = await contract.getBusinessData(businessId);
          dataList.push({
            id: businessId,
            name: data.name,
            encryptedValue: "",
            publicValue1: Number(data.publicValue1) || 0,
            publicValue2: Number(data.publicValue2) || 0,
            description: data.description,
            creator: data.creator,
            timestamp: Number(data.timestamp),
            isVerified: data.isVerified,
            decryptedValue: Number(data.decryptedValue) || 0
          });
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      
      setBusinessData(dataList);
      updateStats(dataList);
      addOperation("Data loaded", dataList.length);
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setBusinessData([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to create data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Wait for FHEVM initialization" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setShowCreateModal(true);
  };

  const createData = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingData(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating with FHE encryption..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("No contract");
      
      const intValue = parseInt(newData.value) || 0;
      const businessId = `data-${Date.now()}`;
      
      const encryptedResult = await encrypt(contractAddress, address, intValue);
      
      const tx = await contract.createBusinessData(
        businessId,
        newData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        parseInt(newData.publicValue1) || 0,
        parseInt(newData.publicValue2) || 0,
        newData.description
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for confirmation..." });
      await tx.wait();
      
      setTransactionStatus({ visible: true, status: "success", message: "Data created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadData();
      setShowCreateModal(false);
      setNewData({ id: "", name: "", value: "", publicValue1: "", publicValue2: "", description: "" });
      addOperation("Data created", businessId);
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Submission failed";
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingData(false); 
    }
  };

  const handleDecryptClick = async (id: string) => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    await decryptData(id);
  };

  const decryptData = async (businessId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      
      const data = await contractRead.getBusinessData(businessId);
      if (data.isVerified) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        addOperation("Data verified (cached)", businessId);
        return Number(data.decryptedValue);
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(businessId);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(businessId, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying decryption..." });
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      
      await loadData();
      addOperation("Data decrypted", businessId);
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      return Number(clearValue);
      
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        await loadData();
        return null;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
  };

  const checkAvailability = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      const available = await contract.isAvailable();
      if (available) {
        setTransactionStatus({ visible: true, status: "success", message: "Contract is available" });
        addOperation("Contract availability checked", "Success");
      }
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
    } catch (e) {
      console.error(e);
    }
  };

  const addOperation = (action: string, data: string) => {
    setOperationHistory(prev => [{
      action,
      timestamp: Date.now(),
      data
    }, ...prev.slice(0, 9)]);
  };

  const updateStats = (data: BusinessData[]) => {
    const verified = data.filter(d => d.isVerified).length;
    const avg = data.length > 0 ? data.reduce((sum, d) => sum + (d.decryptedValue || 0), 0) / data.length : 0;
    setStats({ total: data.length, verified, averageValue: avg });
  };

  const filteredData = businessData.filter(item => {
    const matchesSearch = item.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
                         item.description.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesFilter = !filterVerified || item.isVerified;
    return matchesSearch && matchesFilter;
  });

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Loading FHE Platform...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>FHE Collab Platform</h1>
          <p>Confidential Multi-party Data Analytics</p>
        </div>
        <div className="header-actions">
          <button onClick={checkAvailability} className="check-btn">Check Contract</button>
          <button 
            onClick={handleCreateClick} 
            className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
          >
            + Add Data
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>

      <div className="main-content">
        <div className="left-panel">
          <div className="panel metal-panel">
            <h3>Platform Statistics</h3>
            <div className="stats-grid">
              <div className="stat-item">
                <div className="stat-label">Total Datasets</div>
                <div className="stat-value">{stats.total}</div>
              </div>
              <div className="stat-item">
                <div className="stat-label">Verified</div>
                <div className="stat-value">{stats.verified}</div>
              </div>
              <div className="stat-item">
                <div className="stat-label">Avg Value</div>
                <div className="stat-value">{stats.averageValue.toFixed(1)}</div>
              </div>
            </div>
          </div>

          <div className="panel metal-panel">
            <h3>Operation History</h3>
            <div className="history-list">
              {operationHistory.length === 0 ? (
                <p className="no-history">No operations yet</p>
              ) : (
                operationHistory.map((op, idx) => (
                  <div key={idx} className="history-item">
                    <div className="history-action">{op.action}</div>
                    <div className="history-time">{new Date(op.timestamp).toLocaleTimeString()}</div>
                    <div className="history-data">{op.data}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="center-panel">
          <div className="search-section">
            <div className="search-bar">
              <input 
                type="text" 
                placeholder="Search datasets..." 
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
              <div className="search-filter">
                <label>
                  <input 
                    type="checkbox" 
                    checked={filterVerified}
                    onChange={(e) => setFilterVerified(e.target.checked)}
                  />
                  Show Verified Only
                </label>
              </div>
            </div>
          </div>

          <div className="data-list">
            <div className="list-header">
              <h2>Encrypted Datasets</h2>
              <button onClick={loadData} className="refresh-btn" disabled={isRefreshing}>
                {isRefreshing ? "Refreshing..." : "Refresh"}
              </button>
            </div>
            
            {businessData.length === 0 ? (
              <div className="no-data">
                <p>No datasets found</p>
                <button 
                  className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                  onClick={handleCreateClick}
                >
                  Create First Dataset
                </button>
              </div>
            ) : (
              <div className="data-grid">
                {filteredData.map((item, index) => (
                  <div 
                    className={`data-card ${item.isVerified ? 'verified' : ''} ${selectedData?.id === item.id ? 'selected' : ''}`}
                    key={index}
                    onClick={() => setSelectedData(item)}
                  >
                    <div className="card-header">
                      <h3>{item.name}</h3>
                      <span className={`status-badge ${item.isVerified ? 'verified' : 'encrypted'}`}>
                        {item.isVerified ? '✅ Verified' : '🔐 Encrypted'}
                      </span>
                    </div>
                    <div className="card-body">
                      <p>{item.description}</p>
                      <div className="card-meta">
                        <span>Public Value: {item.publicValue1}</span>
                        <span>Created: {new Date(item.timestamp * 1000).toLocaleDateString()}</span>
                      </div>
                      {item.isVerified && (
                        <div className="decrypted-value">
                          Decrypted: {item.decryptedValue}
                        </div>
                      )}
                    </div>
                    <div className="card-actions">
                      {!item.isVerified && isConnected && isInitialized && (
                        <button 
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDecryptClick(item.id);
                          }}
                          className="decrypt-btn"
                          disabled={isDecrypting}
                        >
                          {isDecrypting ? "Decrypting..." : "Decrypt"}
                        </button>
                      )}
                      {item.isVerified && (
                        <button className="view-btn" onClick={(e) => {
                          e.stopPropagation();
                          setSelectedData(item);
                        }}>
                          View Details
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="right-panel">
          <div className="panel metal-panel">
            <h3>FHE Process Flow</h3>
            <div className="flow-diagram">
              <div className="flow-step">
                <div className="step-icon">🔐</div>
                <div className="step-content">
                  <h4>Data Encryption</h4>
                  <p>Integer data encrypted with FHE</p>
                </div>
              </div>
              <div className="flow-arrow">↓</div>
              <div className="flow-step">
                <div className="step-icon">⛓️</div>
                <div className="step-content">
                  <h4>On-chain Storage</h4>
                  <p>Encrypted data stored publicly</p>
                </div>
              </div>
              <div className="flow-arrow">↓</div>
              <div className="flow-step">
                <div className="step-icon">🔓</div>
                <div className="step-content">
                  <h4>Client Decryption</h4>
                  <p>Offline decryption with relayer-sdk</p>
                </div>
              </div>
              <div className="flow-arrow">↓</div>
              <div className="flow-step">
                <div className="step-icon">✓</div>
                <div className="step-content">
                  <h4>On-chain Verification</h4>
                  <p>Proof verification via FHE.checkSignatures</p>
                </div>
              </div>
            </div>
          </div>

          {selectedData && (
            <div className="panel metal-panel detail-panel">
              <h3>Dataset Details</h3>
              <div className="detail-item">
                <label>Name:</label>
                <span>{selectedData.name}</span>
              </div>
              <div className="detail-item">
                <label>Description:</label>
                <span>{selectedData.description}</span>
              </div>
              <div className="detail-item">
                <label>Public Value 1:</label>
                <span>{selectedData.publicValue1}</span>
              </div>
              <div className="detail-item">
                <label>Public Value 2:</label>
                <span>{selectedData.publicValue2}</span>
              </div>
              <div className="detail-item">
                <label>Creator:</label>
                <span>{selectedData.creator.substring(0, 6)}...{selectedData.creator.substring(38)}</span>
              </div>
              <div className="detail-item">
                <label>Status:</label>
                <span className={`status ${selectedData.isVerified ? 'verified' : 'encrypted'}`}>
                  {selectedData.isVerified ? 'Verified' : 'Encrypted'}
                </span>
              </div>
              {selectedData.isVerified && (
                <div className="detail-item">
                  <label>Decrypted Value:</label>
                  <span className="decrypted-value">{selectedData.decryptedValue}</span>
                </div>
              )}
              <div className="detail-actions">
                <button onClick={() => setSelectedData(null)} className="close-btn">Close</button>
                {!selectedData.isVerified && isConnected && isInitialized && (
                  <button 
                    onClick={() => handleDecryptClick(selectedData.id)}
                    className="decrypt-btn"
                    disabled={isDecrypting}
                  >
                    {isDecrypting ? "Decrypting..." : "Decrypt Now"}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {showCreateModal && (
        <div className="modal-overlay">
          <div className="create-modal">
            <div className="modal-header">
              <h2>Create Encrypted Dataset</h2>
              <button onClick={() => setShowCreateModal(false)} className="close-modal">&times;</button>
            </div>
            <div className="modal-body">
              <div className="form-group">
                <label>Dataset Name *</label>
                <input 
                  type="text" 
                  value={newData.name}
                  onChange={(e) => setNewData({...newData, name: e.target.value})}
                  placeholder="Enter dataset name"
                />
              </div>
              <div className="form-group">
                <label>Encrypted Value (Integer) *</label>
                <input 
                  type="number" 
                  value={newData.value}
                  onChange={(e) => setNewData({...newData, value: e.target.value})}
                  placeholder="Enter integer value"
                />
                <div className="hint">Will be encrypted with FHE</div>
              </div>
              <div className="form-group">
                <label>Public Value 1</label>
                <input 
                  type="number" 
                  value={newData.publicValue1}
                  onChange={(e) => setNewData({...newData, publicValue1: e.target.value})}
                  placeholder="Public metadata 1"
                />
              </div>
              <div className="form-group">
                <label>Public Value 2</label>
                <input 
                  type="number" 
                  value={newData.publicValue2}
                  onChange={(e) => setNewData({...newData, publicValue2: e.target.value})}
                  placeholder="Public metadata 2"
                />
              </div>
              <div className="form-group">
                <label>Description</label>
                <textarea 
                  value={newData.description}
                  onChange={(e) => setNewData({...newData, description: e.target.value})}
                  placeholder="Dataset description"
                />
              </div>
            </div>
            <div className="modal-footer">
              <button onClick={() => setShowCreateModal(false)} className="cancel-btn">Cancel</button>
              <button 
                onClick={createData} 
                disabled={creatingData || isEncrypting || !newData.name || !newData.value}
                className="submit-btn"
              >
                {creatingData || isEncrypting ? "Encrypting..." : "Create Dataset"}
              </button>
            </div>
          </div>
        </div>
      )}

      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;