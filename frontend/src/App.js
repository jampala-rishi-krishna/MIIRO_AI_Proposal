import React, { useState, useEffect, useRef, useLayoutEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, Settings, History, Upload } from 'lucide-react';
import FileUploader from './components/FileUploader.jsx';
import ActionButtons from './components/ActionButtons.jsx';
import PreviewCard from './components/PreviewCard.jsx';
import EmailResponse from './components/EmailResponse.jsx';
import GeneratedSolutions from './components/GeneratedSolutions.jsx';
import UploadSolutionModal from './components/UploadSolutionModal.jsx';
import RFPProcessPopup from './components/RFPProcessPopup.jsx';
import { BrowserRouter as Router, Route, Routes, Navigate, Outlet } from 'react-router-dom';
import Login from './pages/Login';
import Wishlist from './pages/Wishlist';
import Home from './pages/Home';
import Contact from './pages/Contact';
import ChatBox from './components/ChatBox.jsx';
import MiiroLogo from './assets/MIIRO_logo.png';

// This new component handles the authentication check
const ProtectedRoute = ({ authed, redirectPath = '/login' }) => {
  if (!authed) {
    return <Navigate to={redirectPath} replace />;
  }
  return <Outlet />;
};

const RFPSolutionGenerator = () => {
  const [file, setFile] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [solution, setSolution] = useState(null);
  const [error, setError] = useState(null);
  const [downloaded, setDownloaded] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [inputText, setInputText] = useState('');
  const [showSolutions, setShowSolutions] = useState(false);
  const [showUpload, setShowUpload] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [generationMethod, setGenerationMethod] = useState('knowledgeBase'); // 'knowledgeBase' or 'llmOnly'
  const [knowledgeBase, setKnowledgeBase] = useState(null); // 'AIonOS' or null
  const [showProcessPopup, setShowProcessPopup] = useState(false);
  const [processSteps, setProcessSteps] = useState([]);
  const previewContainerRef = useRef(null);
  const [processPopupTop, setProcessPopupTop] = useState(null);
  const [placeholderText, setPlaceholderText] = useState("Describe the group details, dates, requirements, and any special requests...");
  const [viewMode, setViewMode] = useState('proposal'); // 'proposal' or 'email'
  const navigate = useNavigate();
  const previewRef = useRef(null);

  const onFileSelected = (f) => {
    setFile(f);
    setError(null);
    setDownloaded(false);
  };

  const generateSolution = async () => {
    if (!file && !inputText.trim()) {
      setError('Please upload a document or enter a problem statement');
      return;
    }
    setIsProcessing(true);
    setError(null);
    setDownloaded(false);
    try {
      let data;
      if (file) {
        const formData = new FormData();
        formData.append('file', file);
        // Always indicate hotel/MICE proposal type for uploaded RFPs
        formData.append('method', 'hotel_mice');
        if (knowledgeBase) {
          formData.append('knowledge_base', knowledgeBase);
        }
        const response = await fetch('/api/generate-solution', { method: 'POST', body: formData });
        if (!response.ok) {
          let msg = 'Failed to generate solution';
          try { const j = await response.json(); if (j?.detail) msg = j.detail; } catch { }
          throw new Error(msg);
        }
        data = await response.json();
      } else {
        const response = await fetch('/api/generate-solution-text', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: inputText.trim(), method: "hotel_mice", knowledge_base: knowledgeBase })
        });
        if (!response.ok) {
          let msg = 'Failed to generate solution';
          try { const j = await response.json(); if (j?.detail) msg = j.detail; } catch { }
          throw new Error(msg);
        }
        data = await response.json();
      }
      // Handle response shape: { solution, retrieval_info }
      const generated = data?.solution ? data.solution : data;
      const retrievalInfo = data?.retrieval_info || null;
      setSolution(generated);
      setIsEditing(false);

      // Save generated solution to database
      try {
        const email = (() => { try { return sessionStorage.getItem('aionos_user_email') || ''; } catch (e) { return ''; } })();
        await fetch('/api/solutions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-User-Email': email
          },
          body: JSON.stringify(generated),
        });
      } catch (saveError) {
        console.error('Failed to save solution:', saveError);
      }

      // If AIonOS Knowledge Base was used, show process steps popup
      if (generationMethod === 'knowledgeBase' && knowledgeBase === 'AIonOS') {
        const filenames = Array.isArray(retrievalInfo?.filenames) ? retrievalInfo.filenames : [];
        const retrievedCount = typeof retrievalInfo?.retrieved_count === 'number' ? retrievalInfo.retrieved_count : (filenames.length || 0);
        const topList = filenames.slice(0, 3).join(', ');
        const moreCount = Math.max(0, (filenames.length - 3));
        const topMatchesLine = topList ? (`Top matches: ${topList}${moreCount > 0 ? ` (+${moreCount} more)` : ''}`) : 'Top matches identified';
        setProcessSteps([
          'Connected to AIonOS Knowledge Base',
          `Searched relevant documents (${retrievedCount} found)`,
          topMatchesLine,
          'Extracted key sections',
          'Retrieved top matches (RAG)',
          'Generated proposal draft',
          'Assembled final document',
          'Saved to your history'
        ]);
        setShowProcessPopup(true);
      }

    } catch (err) {
      setError(err.message);
    } finally {
      setIsProcessing(false);
    }
  }

  const downloadSolution = async () => {
    if (!solution) return;

    try {
      const email = (() => { try { return sessionStorage.getItem('aionos_user_email') || ''; } catch (e) { return ''; } })();
      const response = await fetch('/api/download-solution', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-User-Email': email
        },
        body: JSON.stringify(solution),
      });

      if (!response.ok) {
        let msg = 'Failed to download solution';
        try { const j = await response.json(); if (j?.detail) msg = j.detail; } catch { }
        throw new Error(msg);
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.style.display = 'none';
      a.href = url;
      // Always use hotel filename
      a.download = 'hotel_group_proposal.docx';
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      setDownloaded(true);
    } catch (err) {
      setError(err.message);
    }
  };

  const resetForm = () => {
    setFile(null);
    setSolution(null);
    setError(null);
    setDownloaded(false);
    setIsEditing(false);
    setInputText('');
  };

  const scrollToUpload = () => {
    const el = document.getElementById('upload-section');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // --- NEW REFS & SCROLL LOGIC ---
  // Create a ref object for each potential section ID
  const sectionRefs = useRef({});

  // Dynamic list of section names to create refs for (Updated for Hotel Proposal)
  const sectionNames = [
    'general_group_information', 'accommodation', 'meeting_and_event_details',
    'food_and_beverage', 'transfers', 'payment_terms', 'legal_clauses'
  ];

  // Initialize refs dynamically
  useEffect(() => {
    sectionNames.forEach(name => {
      sectionRefs.current[name] = sectionRefs.current[name] || React.createRef();
    });
  }, [solution]); // Re-run if solution changes to ensure all refs are fresh

  const handleScrollToSection = (sectionId) => {
    const ref = sectionRefs.current[sectionId];
    if (ref && ref.current) {
      // Scroll smoothly to the element referenced by the key
      ref.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      // Highlight effect
      ref.current.classList.add('bg-yellow-100');
      setTimeout(() => {
        ref.current.classList.remove('bg-yellow-100');
      }, 2000);
    } else {
      console.warn(`Section ref not found for ID: ${sectionId}`);
    }
  };

  /* Recommendations logic temporarily disabled due to missing state
  useEffect(() => {
    if (Array.isArray(recommendations) && recommendations.length > 0) {
      const measure = () => {
        try { setRecHeight(recPopupRef.current ? recPopupRef.current.offsetHeight : 0); } catch (e) { setRecHeight(0); }
      };
      measure();
      const ro = new ResizeObserver(measure);
      if (recPopupRef.current) ro.observe(recPopupRef.current);
      return () => { try { ro.disconnect(); } catch (e) { } };
    } else {
      setRecHeight(0);
    }
  }, [recommendations]);
  */

  useEffect(() => {
    if (!showProcessPopup) {
      setProcessPopupTop(null);
    }
  }, [showProcessPopup]);

  useLayoutEffect(() => {
    if (!showProcessPopup) {
      return;
    }
    const updatePosition = () => {
      if (previewContainerRef.current) {
        const rect = previewContainerRef.current.getBoundingClientRect();
        setProcessPopupTop(rect.top + window.scrollY + 16);
      }
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [showProcessPopup, solution]);

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center py-6">
            <div className="flex items-center">
              <Settings className="h-8 w-8 text-yellow-600 mr-3" />
              <h1 className="text-2xl font-bold text-gray-900">Hotel Proposal Generator</h1>
            </div>
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-4">
                <button
                  onClick={() => setShowSolutions(true)}
                  className="flex items-center gap-2 bg-gray-100 hover:bg-gray-200 px-4 py-2 rounded-md text-sm font-medium text-gray-700"
                >
                  <History className="h-4 w-4" />
                  Generated Solutions
                </button>
                <button
                  onClick={() => setShowUpload(true)}
                  className="flex items-center gap-2 bg-gray-100 hover:bg-gray-200 px-4 py-2 rounded-md text-sm font-medium text-gray-700"
                >
                  <Upload className="h-4 w-4" />
                  Upload Solution
                </button>
              </div>
              <button onClick={() => setShowLogoutModal(true)} className="flex items-center gap-2 bg-red-500 hover:bg-red-600 px-4 py-2 rounded-md text-sm font-medium text-white">Logout </button>
            </div>
          </div>
        </div>
      </header>

      {/* Hero / Home section */}
      <section className="bg-gradient-to-r from-blue-50 to-indigo-50 border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
            <div>
              <h2 className="text-3xl font-bold text-gray-900 mb-3">Generate Hotel Group Proposals in Seconds</h2>
              <p className="text-gray-600 mb-6">Upload hotel group RFPs (PDF/DOCX) or paste inquiry details. Get professional MICE proposals with pricing, facilities, and terms instantly.</p>
              <div className="flex flex-wrap gap-3">
                <button onClick={scrollToUpload} className="bg-blue-600 text-white py-2 px-5 rounded-md hover:bg-blue-700">
                  Create Hotel Proposal
                </button>
              </div>
            </div>
            <div className="hidden md:block">
              <div className="bg-white border border-gray-200 rounded-lg p-4 shadow-sm">
                {solution ? (
                  <div>
                    <div className="flex flex-col items-center text-center mb-4">
                      <img src={MiiroLogo} alt="MIIRO Logo" className="h-10 w-auto mb-2" />
                      <h3 className="text-lg font-semibold text-gray-900">{solution.title}</h3>
                      <p className="text-xs text-gray-600">{solution.date}</p>
                    </div>
                    <div className="space-y-2 text-sm">
                      <div className="bg-amber-50 p-3 rounded">
                        <p className="text-gray-800 font-medium">Proposal Generated</p>
                        <p className="text-gray-600 text-xs mt-1">
                          {solution.general_group_information?.client_name || "Client Name"} • {solution.general_group_information?.group_type || "Group"}
                        </p>
                      </div>
                      {solution.accommodation?.room_types?.length > 0 && (
                        <p className="text-xs text-gray-500">
                          {solution.accommodation.room_types.length} Room Types Included
                        </p>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="h-40 bg-gray-50 border border-dashed border-gray-300 rounded flex items-center justify-center text-gray-400">Hotel Proposal Preview</div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Left Panel - Upload & Controls */}
          <div className="lg:col-span-1" id="upload-section">
            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Provide Input</h2>
              {/* Generation Method Selection */}
              {/* Generation Method Selection */}
              <div className="mb-6">
                <h3 className="text-sm font-semibold text-gray-700 mb-3">Proposal Type</h3>
                <div className="grid grid-cols-1 gap-3">
                  <div
                    className="cursor-pointer border rounded-lg p-3 flex items-start gap-3 bg-yellow-50 border-yellow-500 ring-1 ring-yellow-500"
                  >
                    <div className="mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center flex-shrink-0 border-yellow-600 bg-yellow-600">
                      <div className="w-1.5 h-1.5 rounded-full bg-white" />
                    </div>
                    <div>
                      <h4 className="text-sm font-semibold text-yellow-900">Hotel MICE Proposal</h4>
                      <p className="text-xs text-gray-500 mt-1">Hospitality-focused response for events, room blocks, and banquets.</p>
                    </div>
                  </div>
                </div>

                {/* Advanced Options Toggle (Optional) */}
                <div className="mt-3">
                  <details className="text-xs text-gray-500 cursor-pointer">
                    <summary className="hover:text-gray-700">Advanced Options</summary>
                    <div className="mt-2 pl-2 space-y-2">
                      <div className="flex items-center">
                        <input
                          type="checkbox"
                          id="useKB"
                          checked={knowledgeBase === "AIonOS"}
                          onChange={(e) => setKnowledgeBase(e.target.checked ? "AIonOS" : null)}
                          className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                        />
                        <label htmlFor="useKB" className="ml-2">Use AIonOS Knowledge Base (RAG)</label>
                      </div>
                    </div>
                  </details>
                </div>
              </div>
              {/* Textarea alternative */}
              <div>
                <div className="flex justify-between items-center mb-2">
                  <label className="block text-sm font-medium text-gray-700">Problem Statement / Use Case</label>
                  <button
                    onClick={() => {
                      setPlaceholderText("Subject: Group & Event Requirement\nHi...\nDates: ...\nRooms: ...\nDelegates: ...\n(Paste your hotel email enquiry here)");
                      document.querySelector('textarea')?.focus();
                    }}
                    className="text-xs bg-indigo-100 text-indigo-700 px-2 py-1 rounded hover:bg-indigo-200 font-medium transition-colors"
                  >
                    Hotel Email → Proposal
                  </button>
                </div>
                <textarea
                  className="w-full border rounded-md p-3 text-sm focus:outline-none focus:ring"
                  rows={5}
                  placeholder={placeholderText}
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                />
                <p className="mt-1 text-xs text-gray-500">Either upload a document below or enter text here.</p>
              </div>

              {/* OR divider */}
              <div className="my-4 flex items-center">
                <div className="flex-1 h-px bg-gray-200" />
                <span className="px-3 text-xs text-gray-500">OR</span>
                <div className="flex-1 h-px bg-gray-200" />
              </div>

              <FileUploader onFileSelected={onFileSelected} error={error} onError={setError} />

              {isProcessing && (
                <div className="mb-4">
                  <div className="h-2 w-full bg-blue-100 rounded overflow-hidden">
                    <div className="h-2 w-full bg-blue-600 animate-pulse"></div>
                  </div>
                  <p className="text-xs text-gray-500 mt-2">Processing... this may take a few seconds.</p>
                </div>
              )}

              <ActionButtons
                canGenerate={Boolean(file) || Boolean(inputText.trim())}
                isProcessing={isProcessing}
                hasSolution={Boolean(solution)}
                onGenerate={generateSolution}
                onDownload={downloadSolution}
                onReset={resetForm}
              />
              <p className="mt-1 text-xs text-gray-500">Once you download the generated document file,open the file and click on references and click on update table button to update page numbers</p>

              {/* Error Display */}
              {error && (
                <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-md flex items-start">
                  <AlertCircle className="h-5 w-5 text-red-500 mr-2 mt-0.5 flex-shrink-0" />
                  <p className="text-sm text-red-700">{error}</p>
                </div>
              )}
            </div>
          </div>

          {/* Right Panel - Solution Preview */}
          <div className="lg:col-span-2" ref={previewContainerRef}>
            <div className="bg-white rounded-lg shadow-sm border border-gray-200">
              <div className="p-6 border-b border-gray-200 flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <h2 className="text-lg font-semibold text-gray-900">Generated Solution Preview</h2>
                  {/* View Toggle */}
                  <div className="bg-gray-100 p-1 rounded-lg flex items-center">
                    <button
                      onClick={() => setViewMode('proposal')}
                      className={`px-3 py-1.5 text-sm font-medium rounded-md transition-all ${viewMode === 'proposal'
                        ? 'bg-white text-gray-900 shadow-sm'
                        : 'text-gray-500 hover:text-gray-900'
                        }`}
                    >
                      Full Proposal
                    </button>
                    <button
                      onClick={() => setViewMode('email')}
                      className={`px-3 py-1.5 text-sm font-medium rounded-md transition-all ${viewMode === 'email'
                        ? 'bg-white text-gray-900 shadow-sm'
                        : 'text-gray-500 hover:text-gray-900'
                        }`}
                    >
                      Quick Reply Email
                    </button>
                  </div>
                </div>
                {solution && viewMode === 'proposal' && (
                  <button
                    onClick={() => setIsEditing(!isEditing)}
                    className="text-sm bg-gray-800 text-white px-3 py-1 rounded-md hover:bg-gray-900"
                  >
                    {isEditing ? 'Save' : 'Edit'}
                  </button>
                )}
              </div>
              <div className="p-6">
                {viewMode === 'proposal' ? (
                  <PreviewCard ref={previewRef} solution={solution} editable={isEditing} onChange={setSolution} />
                ) : (
                  <EmailResponse emailContent={solution?.quick_reply_email} proposal={solution} />
                )}
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Generated Solutions Modal */}
      {showSolutions && (
        <GeneratedSolutions onClose={() => setShowSolutions(false)} />
      )}
      {showUpload && (
        <UploadSolutionModal onClose={() => setShowUpload(false)} />
      )}
      {showProcessPopup && (
        <RFPProcessPopup
          steps={processSteps}
          onClose={() => setShowProcessPopup(false)}
          bottomOffset={88}
          offsetLeft={24}
          topOffset={processPopupTop}
        />
      )}
      {/* Logout Modal */}
      {showLogoutModal && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          width: '100vw',
          height: '100vh',
          background: 'rgba(0,0,0,0.2)',
          zIndex: 1000,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backdropFilter: 'blur(4px)'
        }}>
          <div style={{
            background: '#fff',
            borderRadius: '12px',
            boxShadow: '0 2px 16px rgba(0,0,0,0.15)',
            padding: '2rem 2.5rem',
            minWidth: '320px',
            textAlign: 'center',
            zIndex: 1001
          }}>
            <h2 style={{ fontWeight: 'bold', fontSize: '1.25rem', marginBottom: '1rem' }}>Confirm Logout</h2>
            <p style={{ marginBottom: '1.5rem', color: '#444' }}>Are you sure you want to logout?</p>
            <div style={{ display: 'flex', justifyContent: 'center', gap: '1rem' }}>
              <button
                onClick={() => {
                  // Clear session and notify App to clear auth
                  try { sessionStorage.removeItem('aionos_auth'); } catch (err) { }
                  try { window.dispatchEvent(new Event('aionos:logout')); } catch (err) { }
                  setShowLogoutModal(false);
                  navigate('/');
                }}
                style={{ background: '#2563eb', color: '#fff', border: 'none', borderRadius: '6px', padding: '0.5rem 1.5rem', fontWeight: 'bold', cursor: 'pointer' }}
              >
                Yes, Logout
              </button>
              <button
                onClick={() => setShowLogoutModal(false)}
                style={{ background: '#eee', color: '#333', border: 'none', borderRadius: '6px', padding: '0.5rem 1.5rem', fontWeight: 'bold', cursor: 'pointer' }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
      <ChatBox
        solution={solution}
        onScrollToSection={(sectionId) => previewRef.current?.scrollToSection(sectionId)}
      />
    </div>
  );
}

function App() {
  const [authed, setAuthed] = React.useState(false);

  useEffect(() => {
    // Check for a specific reload event to handle /rfp refresh logic
    const isReload = (performance.getEntriesByType && performance.getEntriesByType('navigation')[0]?.type === 'reload') || (performance && performance.navigation?.type === 1);
    const isRFP = window.location.pathname === '/rfp';

    // If the page is reloaded and it's the RFP page, treat it as a logout
    if (isReload && isRFP) {
      try { sessionStorage.removeItem('aionos_auth'); } catch (err) { }
      setAuthed(false);
    } else {
      // Otherwise, attempt to restore auth from session storage
      try {
        if (sessionStorage.getItem('aionos_auth') === '1') {
          setAuthed(true);
        }
      } catch (err) { }
    }

    const handler = () => setAuthed(false);
    window.addEventListener('aionos:logout', handler);
    return () => window.removeEventListener('aionos:logout', handler);
  }, []);
  return (
    <Router>
      <Routes>
        <Route path="/login" element={<Login onAuth={() => setAuthed(true)} />} />
        <Route path="/home" element={<Home />} />
        <Route path="/contact" element={<Contact />} />
        <Route path="/logout" element={<Navigate to="/" replace />} />
        <Route path="/" element={<Home />} />
        <Route element={<ProtectedRoute authed={authed} />}>
          <Route path="/proposal" element={<RFPSolutionGenerator />} />
          {/* Redirect old /rfp to the new /proposal route */}
          <Route path="/rfp" element={<Navigate to="/proposal" replace />} />
          <Route path="/wishlist" element={<Wishlist />} />
        </Route>
      </Routes>
    </Router>
  );
}

export default App;
