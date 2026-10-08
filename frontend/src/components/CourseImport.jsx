import React, { useState } from 'react';
  import axios from 'axios'; // Use axios directly for file uploads

  const CourseImport = ({ onComplete }) => {
    const [file, setFile] = useState(null);
    const [loading, setLoading] = useState(false);
    const [result, setResult] = useState(null);
    const [errors, setErrors] = useState([]);

    const handleFileChange = (e) => {
      const selectedFile = e.target.files[0];
      if (selectedFile) {
        setFile(selectedFile);
      }
      setResult(null);
      setErrors([]);
    };

    const handleUpload = async () => {
      if (!file) {
        alert('Please select a CSV file first!');
        return;
      }

      const formData = new FormData();
      formData.append('file', file);

      setLoading(true);
      setErrors([]);

      try {
        // 1. Get the token from localStorage manually
        const token = localStorage.getItem('token');

        // 2. Use axios directly to ensure FormData is sent as multipart/form-data
        // We use the full URL to the backend
        const response = await axios.post('http://localhost:5000/api/courses/import', formData, {
          headers: {
            'Content-Type': 'multipart/form-data',
            'Authorization': `Bearer ${token}`
          },
        });

        const data = response.data;
        const summary = data.summary || data;

        setResult(summary);
        if (summary.errors && summary.errors.length > 0) {
          setErrors(summary.errors);
        }

        if (onComplete) onComplete();

      } catch (err) {
        console.error('Upload error:', err);
        const serverMessage = err.response?.data?.message || err.message || 'Unknown server error';
        alert(`Server Error: ${serverMessage}`);
      } finally {
        setLoading(false);
      }
    };

    return (
      <div style={{ padding: '20px', border: '1px solid #ddd', borderRadius: '8px', backgroundColor: '#f9f9f9',
  marginBottom: '20px' }}>
        <h3 style={{ marginTop: 0 }}>Import Courses from CSV</h3>
        <p style={{ fontSize: '0.9rem', color: '#666' }}>
          Upload a CSV file with columns: <strong>code, name, creditHours, type</strong>
        </p>

        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', marginBottom: '15px' }}>
          <input type="file" accept=".csv" onChange={handleFileChange} />
          <button 
            onClick={handleUpload} 
            disabled={loading || !file}
            style={{ 
              padding: '8px 16px',
              cursor: (loading || !file) ? 'not-allowed' : 'pointer',
              backgroundColor: (loading || !file) ? '#ccc' : '#007bff',
              color: 'white',
              border: 'none',
              borderRadius: '4px'
            }}
          >
            {loading ? 'Importing...' : 'Upload & Import'}
          </button>
        </div>

        {result && (
          <div style={{ marginTop: '15px', padding: '10px', backgroundColor: '#e8f5e9', borderRadius: '4px',
  border: '1px solid #c8e6c9' }}>
            <strong style={{ color: '#2e7d32' }}>Import Complete!</strong><br />
            ✅ Imported: {result.imported || 0} <br />
            🔄 Updated: {result.updated || 0}
          </div>
        )}

        {errors.length > 0 && (
          <div style={{ marginTop: '15px', padding: '10px', backgroundColor: '#ffebee', borderRadius: '4px',
  border: '1px solid #ffcdd2', color: '#c62828' }}>
            <strong style={{ color: '#c62828' }}>Validation Errors:</strong>
            <ul style={{ fontSize: '0.85rem', margin: '5px 0', paddingLeft: '20px' }}>
              {errors.map((err, idx) => <li key={idx}>{err}</li>)}
            </ul>
          </div>
        )}
      </div>
    );
  };

  export default CourseImport;