import { useState, useEffect } from 'react';
import axios from 'axios';

export default function OpenSwaps() {
  const [swaps, setSwaps] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const fetchOpenSwaps = async () => {
      try {
        // Ensure your token is saved in localStorage
        const token = localStorage.getItem('token'); 
        
        // Make sure the URL matches your backend route exactly
        const response = await axios.get('http://localhost:5000/api/swaps/open', {
          headers: { Authorization: `Bearer ${token}` }
        });
        setSwaps(response.data.requests);
      } catch (err) {
        console.error(err);
        setError(err.response?.data?.message || 'Failed to load open swaps');
      } finally {
        setLoading(false);
      }
    };

    fetchOpenSwaps();
  }, []);

  if (loading) return <div>Loading open swaps...</div>;
  if (error) return <div style={{ color: 'red' }}>Error: {error}</div>;

  return (
    <div>
      <h2>Open Swap Requests</h2>
      {swaps.length === 0 ? (
        <p>No eligible swaps found.</p>
      ) : (
        <ul>
          {swaps.map((swap) => (
            <li key={swap.swapId} style={{ border: '1px solid #ccc', margin: '10px', padding: '10px' }}>
              <p><strong>Term:</strong> {swap.term}</p>
              <p><strong>Requester's Current Group:</strong> {swap.currentGroup}</p>
              <p><strong>Desired Groups:</strong> {swap.desiredGroups.join(', ')}</p>
              <button onClick={() => alert('Complete Swap clicked (Req 37)')}>
                Complete Swap
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}