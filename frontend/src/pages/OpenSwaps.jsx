import { useState, useEffect } from 'react';
import axios from 'axios';

export default function OpenSwaps() {
  const [swaps, setSwaps] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMsg, setSuccessMsg] = useState('');
  
  // State for the popup modal
  const [selectedSwap, setSelectedSwap] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const fetchOpenSwaps = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('token'); 
      const response = await axios.get('http://localhost:5000/api/swaps/open', {
        headers: { Authorization: `Bearer ${token}` }
      });
      setSwaps(response.data.requests);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load open swaps');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOpenSwaps();
  }, []);

  const handleOpenModal = (swap) => {
    setSelectedSwap(swap);
    setIsModalOpen(true);
    setSuccessMsg('');
  };

  const handleConfirmSwap = async () => {
    try {
      const token = localStorage.getItem('token');
      
      await axios.patch(`http://localhost:5000/api/swaps/${selectedSwap.swapId}/complete`, {}, {
        headers: { Authorization: `Bearer ${token}` }
      });

      setIsModalOpen(false);
      setSelectedSwap(null);
      setSuccessMsg('Swap completed successfully! Your schedule has been updated.');
      fetchOpenSwaps(); 
      
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to complete swap');
    }
  };

  if (loading) return <div>Loading open swaps...</div>;
  if (error) return <div style={{ color: 'red' }}>Error: {error}</div>;

  return (
    <div>
      <h2>Open Swap Requests</h2>
      
      {successMsg && (
        <div style={{ backgroundColor: '#d4edda', color: '#155724', padding: '10px', marginBottom: '15px', borderRadius: '4px' }}>
          {successMsg}
        </div>
      )}

      {swaps.length === 0 ? (
        <p>No eligible swaps found.</p>
      ) : (
        <ul>
          {swaps.map((swap) => (
            <li key={swap.swapId} style={{ border: '1px solid #ccc', margin: '10px', padding: '10px' }}>
              <p><strong>Requester's Current Group:</strong> {swap.currentGroup}</p>
              <p><strong>Desired Groups:</strong> {swap.desiredGroups.join(', ')}</p>
              
              <button onClick={() => handleOpenModal(swap)} style={{ padding: '8px 12px', cursor: 'pointer' }}>
                Complete Swap
              </button>
            </li>
          ))}
        </ul>
      )}

      {/* --- THE POPUP MODAL --- */}
      {isModalOpen && selectedSwap && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex',
          justifyContent: 'center', alignItems: 'center', zIndex: 1000
        }}>
          <div style={{
            backgroundColor: 'white', padding: '20px', borderRadius: '8px',
            maxWidth: '400px', width: '100%', boxShadow: '0 4px 6px rgba(0,0,0,0.1)'
          }}>
            <h3 style={{ marginTop: 0 }}>Confirm Swap</h3>
            <p>Are you sure you want to swap your group with this student?</p>
            <p>You will move to <strong>{selectedSwap.currentGroup}</strong>.</p>
            
            <div style={{ display: 'flex', gap: '10px', marginTop: '20px', justifyContent: 'flex-end' }}>
              <button 
                onClick={() => setIsModalOpen(false)}
                style={{ padding: '8px 12px', cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button 
                onClick={handleConfirmSwap} 
                style={{ backgroundColor: '#28a745', color: 'white', padding: '8px 12px', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
              >
                Confirm Swap
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}