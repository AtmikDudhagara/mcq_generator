import React, { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FileText, UploadCloud, FileUp, CheckCircle, Image as ImageIcon,
  Settings, BrainCircuit, Target, RefreshCw, X, ArrowRight,
  Sun, Moon, BookOpen, Layers, Zap, Home, Award, Download,
  FileQuestion, StickyNote, Highlighter, Star, ChevronRight, Eye, EyeOff, Check
} from 'lucide-react';
import axios from 'axios';

import API_BASE_URL from './config';

const API = API_BASE_URL;

// ── CONFETTI COMPONENT ─────────────────────────────────────────────────────
function Confetti({ active }) {
  if (!active) return null;
  const colors = ['#6366f1', '#8b5cf6', '#22d3ee', '#34d399', '#fb7185', '#fbbf24', '#a78bfa', '#f472b6'];
  const pieces = Array.from({ length: 50 }, (_, i) => ({
    id: i,
    left: Math.random() * 100 + '%',
    color: colors[i % colors.length],
    delay: Math.random() * 0.8 + 's',
    size: Math.random() * 8 + 6,
    shape: Math.random() > 0.5 ? '50%' : '2px',
  }));
  return (
    <div className="confetti-container">
      {pieces.map(p => (
        <div key={p.id} className="confetti-piece" style={{
          left: p.left, background: p.color, animationDelay: p.delay,
          width: p.size, height: p.size, borderRadius: p.shape
        }} />
      ))}
    </div>
  );
}

// ── TOAST NOTIFICATIONS ────────────────────────────────────────────────────
function ToastContainer({ toasts, onDismiss }) {
  return (
    <div className="toast-container">
      <AnimatePresence>
        {toasts.map(t => (
          <motion.div
            key={t.id}
            initial={{ opacity: 0, x: 60, scale: 0.9 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 60, scale: 0.9 }}
            className={`toast toast-${t.type}`}
            onClick={() => onDismiss(t.id)}
            style={{ cursor: 'pointer' }}
          >
            {t.type === 'success' ? <CheckCircle size={18} /> : t.type === 'error' ? <X size={18} /> : <Zap size={18} />}
            {t.message}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

export default function App() {
  const [theme, setTheme] = useState('dark');
  const [currentPage, setCurrentPage] = useState('home');

  const [fileId, setFileId] = useState(null);
  const [fileMeta, setFileMeta] = useState(null);
  const [filePreview, setFilePreview] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [dragging, setDragging] = useState(false);

  const [numQs, setNumQs] = useState(10);
  const [topic, setTopic] = useState('');
  const [difficulty, setDifficulty] = useState('medium');
  const [mode, setMode] = useState('mcq');

  const [questions, setQuestions] = useState([]);
  const [answered, setAnswered] = useState({});
  const [results, setResults] = useState(null);
  const [notes, setNotes] = useState(null);
  const [keywords, setKeywords] = useState([]);
  const [showConfetti, setShowConfetti] = useState(false);

  // Toasts
  const [toasts, setToasts] = useState([]);
  const toastId = useRef(0);
  const addToast = (message, type = 'info') => {
    const id = ++toastId.current;
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 3500);
  };
  const dismissToast = (id) => setToasts(prev => prev.filter(t => t.id !== id));

  const fileInputRef = useRef(null);
  const workspaceRef = useRef(null);
  const outputRef = useRef(null);

  useEffect(() => { document.documentElement.setAttribute('data-theme', theme); }, [theme]);
  const toggleTheme = () => setTheme(p => p === 'dark' ? 'light' : 'dark');
  const triggerUpload = () => fileInputRef.current.click();

  // Step progress
  const currentStep = !fileId ? 0 : !hasOutput() ? 1 : 2;
  function hasOutput() { return questions.length > 0 || notes !== null || keywords.length > 0; }

  // ── DRAG & DROP ──────────────────────────────────────────────────────────────
  const handleDragOver = useCallback((e) => { e.preventDefault(); setDragging(true); }, []);
  const handleDragLeave = useCallback(() => setDragging(false), []);
  const handleDrop = useCallback((e) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) processFile(file);
  }, []);

  // ── FILE UPLOAD ──────────────────────────────────────────────────────────────
  const processFile = async (file) => {
    const ext = '.' + file.name.split('.').pop().toLowerCase();
    if (!['.pdf', '.ppt', '.pptx', '.jpg', '.jpeg', '.png'].includes(ext)) {
      setErrorMsg('Unsupported format. Upload PDF, PPTX, JPG, or PNG.');
      addToast('Unsupported file format', 'error');
      return;
    }
    setErrorMsg('');
    setIsUploading(true);
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await axios.post(`${API}/api/upload`, fd);
      if (res.data.success) {
        setFileId(res.data.file_id);
        const ft = res.data.file_type;
        setFileMeta({
          name: res.data.filename,
          type: ft === 'pdf' ? 'PDF' : ft === 'pptx' ? 'PPTX' : 'Image',
          words: res.data.word_count
        });
        setFilePreview(res.data.preview || '');
        addToast('File uploaded successfully', 'success');
        setTimeout(() => workspaceRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 400);
      } else {
        setErrorMsg(res.data.error || 'Upload failed');
        addToast(res.data.error || 'Upload failed', 'error');
      }
    } catch (err) {
      const msg = err.response?.data?.error || err.message || 'Could not connect to the server.';
      setErrorMsg(msg);
      addToast(msg, 'error');
    } finally {
      setIsUploading(false);
    }
  };

  const handleFileChange = async (e) => {
    const file = e.target.files[0];
    if (file) processFile(file);
  };

  const removeFile = () => {
    setFileId(null); setFileMeta(null); setFilePreview('');
    setQuestions([]); setAnswered({});
    setNotes(null); setKeywords([]);
    setShowPreview(false);
  };

  // ── GENERATE ─────────────────────────────────────────────────────────────────
  const handleGenerate = async () => {
    if (!fileId) return;
    setErrorMsg('');
    setIsGenerating(true);

    try {
      if (mode === 'mcq') {
        const res = await axios.post(`${API}/api/generate`, {
          file_id: fileId, num_questions: parseInt(numQs) || 10, difficulty, topic: topic.trim()
        });
        if (res.data.success) {
          setQuestions(res.data.questions);
          setAnswered({});
          setNotes(null); setKeywords([]);
          addToast(`${res.data.questions.length} questions generated`, 'success');
        } else { setErrorMsg(res.data.error || 'Generation failed'); addToast('Generation failed', 'error'); }
      } else if (mode === 'notes') {
        const res = await axios.post(`${API}/api/notes`, { file_id: fileId, topic: topic.trim() });
        if (res.data.success) {
          setNotes(res.data.notes);
          setQuestions([]); setKeywords([]);
          addToast('Short notes created', 'success');
        } else { setErrorMsg(res.data.error || 'Notes generation failed'); addToast('Notes generation failed', 'error'); }
      } else if (mode === 'keywords') {
        const res = await axios.post(`${API}/api/keywords`, { file_id: fileId, topic: topic.trim() });
        if (res.data.success) {
          setKeywords(res.data.keywords);
          setQuestions([]); setNotes(null);
          addToast(`${res.data.keywords.length} key terms found`, 'success');
        } else { setErrorMsg(res.data.error || 'Extraction failed'); addToast('Extraction failed', 'error'); }
      }
      setTimeout(() => outputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 400);
    } catch (err) {
      const msg = err.response?.data?.error || err.message || 'Request failed.';
      setErrorMsg(msg);
      addToast(msg, 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleAnswerClick = (qi, key) => {
    if (answered[qi] !== undefined) return;
    setAnswered(prev => ({ ...prev, [qi]: key }));
  };

  const handleSubmitQuiz = async () => {
    if (!questions.length) return;
    try {
      const res = await axios.post(`${API}/api/quiz/submit`, { answers: answered, questions });
      if (res.data.success) {
        setResults(res.data);
        setCurrentPage('report');
        if (res.data.percentage >= 50) {
          setShowConfetti(true);
          setTimeout(() => setShowConfetti(false), 4000);
        }
        setTimeout(() => window.scrollTo({ top: 0, behavior: 'smooth' }), 100);
      }
    } catch (err) { addToast('Could not submit: ' + err.message, 'error'); }
  };

  const handleRestart = () => {
    removeFile(); setResults(null); setCurrentPage('home');
    setTimeout(() => window.scrollTo({ top: 0, behavior: 'smooth' }), 100);
  };

  const handleDownloadPDF = async () => {
    const html2pdf = (await import('html2pdf.js')).default;
    const el = document.createElement('div');
    el.innerHTML = `
      <div style="padding:40px;font-family:'Inter',sans-serif;color:#333;background:#fff">
        <h1 style="text-align:center;color:#6366f1;margin-bottom:20px;font-family:'Space Grotesk',sans-serif">QuizGen - MCQ Report</h1>
        <hr style="margin-bottom:40px;border:1px solid #eee"/>
        ${questions.map((q, i) => `
          <div style="margin-bottom:35px;page-break-inside:avoid">
            <h3 style="margin-bottom:15px;color:#1e1b4b;font-size:18px">${i + 1}. ${q.question}</h3>
            ${Object.entries(q.options).map(([k, v]) => `<p style="margin:8px 0;padding-left:20px;font-size:15px;color:#444"><strong>${k})</strong> ${v}</p>`).join('')}
            <div style="margin-top:15px;padding:15px;background:#f5f3ff;border-left:4px solid #6366f1;font-size:14px;color:#555">
              <strong>Correct: ${q.correct_answer}</strong><br/>${q.explanation}
            </div>
          </div>
        `).join('')}
      </div>
    `;
    html2pdf().from(el).set({ margin: 15, filename: 'QuizGen_MCQs.pdf', jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' } }).save();
    addToast('PDF downloaded', 'success');
  };

  const modes = [
    { id: 'mcq', label: 'MCQs', icon: FileQuestion, desc: 'Generate quiz questions' },
    { id: 'notes', label: 'Short Notes', icon: StickyNote, desc: 'Create study notes' },
    { id: 'keywords', label: 'Key Terms', icon: Highlighter, desc: 'Extract important terms' },
  ];

  const steps = [
    { label: 'Upload', num: 1 },
    { label: 'Configure', num: 2 },
    { label: 'Generate', num: 3 },
  ];

  // ═══════════════════════════════════════════════════════════════════════════════
  return (
    <>
      <div className="ambient-bg">
        <div className="ambient-orb orb-a" />
        <div className="ambient-orb orb-b" />
        <div className="ambient-orb orb-c" />
      </div>
      <div className="grid-pattern" />
      <Confetti active={showConfetti} />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />

      {/* ── CUTE LOADING OVERLAY ── */}
      <AnimatePresence>
        {(isUploading || isGenerating) && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            style={{
              position: 'fixed', inset: 0, zIndex: 9999,
              background: theme === 'dark' ? 'rgba(6,7,10,0.94)' : 'rgba(245,243,255,0.94)',
              backdropFilter: 'blur(30px)',
              display: 'flex', alignItems: 'center', justifyContent: 'center'
            }}
          >
            <motion.div
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 200, damping: 20 }}
              style={{ textAlign: 'center' }}
            >
              {/* Pulsing icon */}
              <div className="loader-icon">
                {isUploading
                  ? <UploadCloud size={52} color="var(--accent-indigo)" />
                  : mode === 'mcq'
                    ? <FileQuestion size={52} color="var(--accent-violet)" />
                    : mode === 'notes'
                      ? <StickyNote size={52} color="var(--accent-emerald)" />
                      : <Highlighter size={52} color="var(--accent-amber)" />
                }
              </div>

              {/* Bouncing dots */}
              <div className="cute-loader">
                <div className="dot" /><div className="dot" /><div className="dot" /><div className="dot" /><div className="dot" />
              </div>

              <h2 style={{ fontSize: '1.4rem', fontFamily: 'Space Grotesk', fontWeight: 700, marginBottom: '6px' }}>
                {isUploading ? 'Processing Document' : mode === 'mcq' ? 'Generating Questions' : mode === 'notes' ? 'Creating Notes' : 'Extracting Terms'}
                <span className="typing-dots" />
              </h2>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>Hang tight, this takes a moment</p>
            </motion.div>
          </motion.div>
        )}

        {/* ── RESULTS OVERLAY ── */}
        {(currentPage === 'report' && results) && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            style={{
              position: 'fixed', inset: 0, zIndex: 10000,
              background: theme === 'dark' ? 'rgba(6,7,10,0.92)' : 'rgba(245,243,255,0.92)',
              backdropFilter: 'blur(30px)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px'
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.85, y: 40 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ type: 'spring', stiffness: 120, damping: 18 }}
              style={{
                background: 'var(--bg-elevated)', borderRadius: 'var(--radius-xl)',
                border: `2px solid ${results.percentage >= 50 ? 'var(--accent-emerald)' : 'var(--accent-rose)'}`,
                boxShadow: `0 30px 80px ${results.percentage >= 50 ? 'rgba(52,211,153,0.2)' : 'rgba(251,113,133,0.2)'}`,
                textAlign: 'center', padding: '40px', width: '90%', maxWidth: '480px', maxHeight: '90vh', overflowY: 'auto'
              }}
            >
              <motion.div initial={{ rotate: -20, scale: 0 }} animate={{ rotate: 0, scale: 1 }} transition={{ delay: 0.2, type: 'spring', bounce: 0.6 }}>
                <Award size={48} color={results.percentage >= 50 ? 'var(--accent-emerald)' : 'var(--accent-rose)'} style={{ marginBottom: '16px' }} />
              </motion.div>
              <h2 style={{ fontSize: '1.6rem', fontFamily: 'Space Grotesk', fontWeight: 700, marginBottom: '6px', color: results.percentage >= 50 ? 'var(--accent-emerald)' : 'var(--accent-rose)' }}>
                {results.percentage >= 50 ? 'Great Job!' : 'Keep Practicing!'}
              </h2>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem', marginBottom: '24px' }}>Your Performance Summary</p>
              <motion.div
                initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.4, type: 'spring', bounce: 0.5 }}
                style={{ fontSize: '3.5rem', fontWeight: 800, fontFamily: 'Space Grotesk', lineHeight: 1, marginBottom: '24px', color: results.percentage >= 50 ? 'var(--accent-emerald)' : 'var(--accent-rose)' }}
              >{results.percentage}%</motion.div>
              <div style={{ display: 'inline-flex', gap: '32px', background: 'var(--bg-secondary)', padding: '16px 32px', borderRadius: 'var(--radius-full)', border: '1px solid var(--border-default)', marginBottom: '28px' }}>
                <div>
                  <div style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--accent-emerald)', fontFamily: 'Space Grotesk' }}>{results.score}</div>
                  <div style={{ fontSize: '0.7rem', color: 'var(--accent-emerald)', textTransform: 'uppercase', letterSpacing: '2px', fontWeight: 700 }}>Correct</div>
                </div>
                <div style={{ width: '1px', background: 'var(--border-default)' }} />
                <div>
                  <div style={{ fontSize: '1.5rem', fontWeight: 800, fontFamily: 'Space Grotesk' }}>{results.total}</div>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '2px', fontWeight: 700 }}>Total</div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
                <button onClick={handleDownloadPDF} className="btn btn-primary" style={{ padding: '12px 22px', fontSize: '0.9rem' }}><Download size={16} /> PDF</button>
                <button onClick={() => setCurrentPage('home')} className="btn btn-ghost" style={{ padding: '12px 22px', fontSize: '0.9rem' }}><Home size={16} /> Review</button>
                <button onClick={handleRestart} className="btn btn-ghost" style={{ padding: '12px 22px', fontSize: '0.9rem' }}><RefreshCw size={16} /> New</button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ════ NAVIGATION ════ */}
      <div style={{ position: 'sticky', top: '14px', zIndex: 1000, padding: '0 20px', display: 'flex', justifyContent: 'center' }}>
        <nav style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          padding: '10px 20px', background: 'var(--nav-bg)', backdropFilter: 'blur(40px)',
          border: '1px solid var(--nav-border)', borderRadius: 'var(--radius-full)',
          width: '100%', maxWidth: '960px', boxShadow: '0 4px 24px rgba(0,0,0,0.15)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ background: 'var(--gradient-primary)', padding: '8px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <BrainCircuit color="#fff" size={20} strokeWidth={2.5} />
            </div>
            <span style={{ fontSize: '1.2rem', fontWeight: 700, fontFamily: 'Space Grotesk', letterSpacing: '-0.02em' }} className="gradient-text">QuizGen</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-secondary)', padding: '6px 16px', borderRadius: 'var(--radius-full)', border: '1px solid var(--border-subtle)', background: 'var(--bg-card)' }}>by Vidisha</span>
            <button onClick={toggleTheme} style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', cursor: 'pointer', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '9px', borderRadius: '50%', transition: 'all 0.3s' }}>
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>
          </div>
        </nav>
      </div>

      {/* ════ MAIN ════ */}
      <div style={{ position: 'relative', zIndex: 1 }}>
        <main style={{ maxWidth: '960px', margin: '0 auto', padding: '60px 24px 80px' }}>

          {/* ── HERO ── */}
          <section style={{ textAlign: 'center', marginBottom: '120px', paddingTop: '40px' }}>
            <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7 }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '8px 18px', borderRadius: 'var(--radius-full)', background: 'var(--bg-card)', border: '1px solid var(--border-default)', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '1.5px', marginBottom: '28px' }}>
                <Zap size={14} color="var(--accent-indigo)" /> AI-Powered Study Tool
              </div>
              <h1 className="hero-heading">
                Turn Documents into<br />
                <span className="gradient-text">Smart Study Material</span>
              </h1>
              <p style={{ fontSize: '1.15rem', color: 'var(--text-secondary)', maxWidth: '600px', margin: '0 auto 36px', lineHeight: 1.7, fontWeight: 400 }}>
                Upload PDF, PPTX, or images. Generate MCQs, short notes, and key terms with detailed explanations.
              </p>
              <button onClick={() => workspaceRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })} className="btn btn-primary" style={{ fontSize: '1.05rem', padding: '16px 36px' }}>
                Get Started <ArrowRight size={18} />
              </button>
            </motion.div>
          </section>

          {/* ── FEATURES ── */}
          <section style={{ marginBottom: '120px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px' }}>
              {[
                { icon: Layers, title: 'Multi-Format', desc: 'PDF, PPTX, JPG, PNG supported.', color: 'var(--accent-cyan)' },
                { icon: FileQuestion, title: 'MCQ Generation', desc: 'AI-powered quiz questions.', color: 'var(--accent-violet)' },
                { icon: StickyNote, title: 'Short Notes', desc: 'Structured study summaries.', color: 'var(--accent-emerald)' },
                { icon: Highlighter, title: 'Key Terms', desc: 'Important terms highlighted.', color: 'var(--accent-amber)' },
              ].map((f, i) => (
                <motion.div key={i} initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-60px" }} transition={{ delay: i * 0.08, duration: 0.5 }} className="card" style={{ padding: '28px' }}>
                  <div style={{ color: f.color, marginBottom: '16px' }}><f.icon size={28} strokeWidth={1.8} /></div>
                  <h3 style={{ fontSize: '1.05rem', marginBottom: '6px', fontWeight: 700 }}>{f.title}</h3>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', lineHeight: 1.5 }}>{f.desc}</p>
                </motion.div>
              ))}
            </div>
          </section>

          {/* ── WORKSPACE ── */}
          <section ref={workspaceRef} style={{ scrollMarginTop: '100px' }}>
            <div style={{ marginBottom: '24px' }}>
              <h2 className="section-heading">Workspace</h2>
              <p className="section-subtitle">Upload a document, pick a mode, and generate.</p>
            </div>

            {/* STEP PROGRESS */}
            <div className="steps-bar">
              {steps.map((s, i) => (
                <React.Fragment key={s.num}>
                  <div className={`step-item ${currentStep === i ? 'active' : currentStep > i ? 'completed' : ''}`}>
                    <div className="step-dot">
                      {currentStep > i ? <Check size={14} strokeWidth={3} /> : s.num}
                    </div>
                    <span>{s.label}</span>
                  </div>
                  {i < steps.length - 1 && <div className={`step-connector ${currentStep > i ? 'done' : ''}`} />}
                </React.Fragment>
              ))}
            </div>

            {/* MODE TABS */}
            <div style={{ display: 'flex', gap: '8px', marginBottom: '24px', flexWrap: 'wrap' }}>
              {modes.map(m => (
                <button key={m.id} onClick={() => setMode(m.id)} style={{
                  display: 'flex', alignItems: 'center', gap: '8px',
                  padding: '10px 20px', borderRadius: 'var(--radius-full)',
                  fontSize: '0.88rem', fontWeight: 600, cursor: 'pointer',
                  fontFamily: 'Space Grotesk', transition: 'all 0.3s',
                  border: mode === m.id ? '1.5px solid var(--accent-indigo)' : '1.5px solid var(--border-default)',
                  background: mode === m.id ? 'rgba(99,102,241,0.12)' : 'transparent',
                  color: mode === m.id ? 'var(--accent-indigo)' : 'var(--text-secondary)',
                }}>
                  <m.icon size={16} /> {m.label}
                </button>
              ))}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '20px' }}>

              {/* UPLOAD CARD */}
              <motion.div className="card-static" initial={{ opacity: 0, x: -20 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '24px' }}>
                  <div style={{ background: 'rgba(99,102,241,0.1)', border: '1px solid rgba(99,102,241,0.2)', padding: '10px', borderRadius: 'var(--radius-sm)', color: 'var(--accent-indigo)' }}>
                    <UploadCloud size={22} />
                  </div>
                  <h3 style={{ fontSize: '1.15rem', fontWeight: 700 }}>Upload Document</h3>
                </div>

                {!fileId ? (
                  <div
                    className={`upload-area ${dragging ? 'dragging' : ''}`}
                    onClick={triggerUpload}
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                  >
                    <input type="file" ref={fileInputRef} onChange={handleFileChange} accept=".pdf,.ppt,.pptx,.jpg,.jpeg,.png" style={{ display: 'none' }} />
                    <div style={{ background: 'var(--bg-secondary)', padding: '20px', borderRadius: '50%', border: '1px solid var(--border-default)' }}>
                      <FileUp size={28} color="var(--accent-indigo)" strokeWidth={1.8} />
                    </div>
                    <div style={{ fontWeight: 600, fontSize: '1.05rem' }}>
                      {dragging ? 'Drop your file here' : 'Drag & drop or click to browse'}
                    </div>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', justifyContent: 'center' }}>
                      {['PDF', 'PPTX', 'JPG', 'PNG'].map(f => (
                        <span key={f} style={{
                          fontSize: '0.7rem', fontWeight: 600, padding: '3px 10px', borderRadius: 'var(--radius-full)',
                          background: f === 'PDF' ? 'rgba(251,113,133,0.12)' : f === 'PPTX' ? 'rgba(251,191,36,0.12)' : 'rgba(34,211,238,0.12)',
                          color: f === 'PDF' ? 'var(--accent-rose)' : f === 'PPTX' ? 'var(--accent-amber)' : 'var(--accent-cyan)'
                        }}>{f}</span>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div>
                    <div style={{ background: 'var(--bg-secondary)', border: '1px solid var(--accent-emerald)', borderRadius: 'var(--radius-md)', padding: '24px', display: 'flex', alignItems: 'center', gap: '16px' }}>
                      <div style={{ background: 'rgba(52,211,153,0.1)', border: '1px solid rgba(52,211,153,0.25)', padding: '14px', borderRadius: 'var(--radius-sm)' }}>
                        {fileMeta.type === 'Image' ? <ImageIcon size={26} color="var(--accent-emerald)" strokeWidth={1.8} /> : <FileText size={26} color="var(--accent-emerald)" strokeWidth={1.8} />}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: '1rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginBottom: '4px' }}>{fileMeta.name}</div>
                        <div style={{ fontSize: '0.85rem', color: 'var(--accent-emerald)', fontWeight: 600 }}>{fileMeta.type} - {fileMeta.words.toLocaleString()} words</div>
                      </div>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        {filePreview && (
                          <button onClick={() => setShowPreview(p => !p)} style={{
                            background: 'rgba(99,102,241,0.1)', border: '1px solid rgba(99,102,241,0.3)',
                            color: 'var(--accent-indigo)', padding: '10px', borderRadius: 'var(--radius-sm)',
                            cursor: 'pointer', display: 'flex'
                          }}>
                            {showPreview ? <EyeOff size={18} strokeWidth={2} /> : <Eye size={18} strokeWidth={2} />}
                          </button>
                        )}
                        <button onClick={removeFile} style={{
                          background: 'rgba(251,113,133,0.1)', border: '1px solid rgba(251,113,133,0.3)',
                          color: 'var(--accent-rose)', padding: '10px', borderRadius: 'var(--radius-sm)',
                          cursor: 'pointer', display: 'flex'
                        }}>
                          <X size={18} strokeWidth={2.5} />
                        </button>
                      </div>
                    </div>

                    {/* TEXT PREVIEW */}
                    <AnimatePresence>
                      {showPreview && filePreview && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          style={{ overflow: 'hidden' }}
                        >
                          <div className="text-preview">{filePreview}</div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                )}

                {errorMsg && (
                  <div style={{ marginTop: '16px', padding: '14px 18px', background: 'rgba(251,113,133,0.08)', border: '1px solid rgba(251,113,133,0.3)', borderRadius: 'var(--radius-sm)', color: 'var(--accent-rose)', fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: '10px', fontWeight: 500 }}>
                    <X size={16} strokeWidth={2.5} /> {errorMsg}
                  </div>
                )}
              </motion.div>

              {/* SETTINGS CARD */}
              <motion.div className="card-static" initial={{ opacity: 0, x: 20 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '24px' }}>
                  <div style={{ background: 'rgba(34,211,238,0.1)', border: '1px solid rgba(34,211,238,0.2)', padding: '10px', borderRadius: 'var(--radius-sm)', color: 'var(--accent-cyan)' }}>
                    <Settings size={22} />
                  </div>
                  <h3 style={{ fontSize: '1.15rem', fontWeight: 700 }}>Settings</h3>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                  {mode === 'mcq' && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600, marginBottom: '8px', letterSpacing: '1px', textTransform: 'uppercase' }}>Questions</label>
                        <input type="number" value={numQs} onChange={e => setNumQs(e.target.value)} min={1} max={30} />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600, marginBottom: '8px', letterSpacing: '1px', textTransform: 'uppercase' }}>Difficulty</label>
                        <div style={{ display: 'flex', gap: '6px' }}>
                          {['easy', 'medium', 'hard'].map(level => (
                            <button key={level} onClick={() => setDifficulty(level)} className={`diff-btn ${difficulty === level ? `active-${level}` : ''}`}>
                              {level === 'medium' ? 'Med' : level}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  <div>
                    <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600, marginBottom: '8px', letterSpacing: '1px', textTransform: 'uppercase' }}>Topic (Optional)</label>
                    <input type="text" placeholder="e.g. Machine Learning basics" value={topic} onChange={e => setTopic(e.target.value)} />
                  </div>

                  <button disabled={!fileId} onClick={handleGenerate} className="btn btn-primary" style={{ width: '100%', padding: '16px', fontSize: '1rem', borderRadius: 'var(--radius-md)' }}>
                    <BrainCircuit size={20} /> {!fileId ? 'Upload a file first' : mode === 'mcq' ? 'Generate Questions' : mode === 'notes' ? 'Generate Notes' : 'Extract Key Terms'}
                  </button>
                </div>
              </motion.div>
            </div>
          </section>

          {/* ════ OUTPUT SECTION ════ */}
          {hasOutput() && (
            <section ref={outputRef} style={{ marginTop: '100px', scrollMarginTop: '100px' }}>

              {questions.length > 0 && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: '40px', flexWrap: 'wrap', gap: '16px' }}>
                    <div>
                      <h2 className="section-heading">Quiz</h2>
                      <p className="section-subtitle">Select the correct answer for each question.</p>
                    </div>
                    <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-default)', padding: '10px 20px', borderRadius: 'var(--radius-full)', color: 'var(--accent-cyan)', fontWeight: 700, fontSize: '0.95rem', fontFamily: 'Space Grotesk' }}>
                      {Object.keys(answered).length} / {questions.length} answered
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '28px' }}>
                    {questions.map((q, i) => {
                      const correctKey = q.correct_answer;
                      const userKey = answered[i];
                      const isAnswered = userKey !== undefined;
                      return (
                        <motion.div key={i} initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-60px" }} className="card-static" style={{ padding: '32px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '20px' }}>
                            <div style={{ background: 'var(--gradient-primary)', color: '#fff', padding: '5px 14px', borderRadius: 'var(--radius-full)', fontWeight: 700, fontSize: '0.85rem', fontFamily: 'Space Grotesk' }}>Q{i + 1}</div>
                          </div>
                          <div style={{ fontSize: '1.1rem', fontWeight: 500, marginBottom: '24px', lineHeight: 1.7 }}>{q.question}</div>
                          <div className="mcq-grid">
                            {Object.entries(q.options).map(([k, v]) => {
                              let cls = 'mcq-option';
                              if (isAnswered) { if (k === correctKey) cls += ' is-correct'; else if (k === userKey) cls += ' is-wrong'; }
                              return (
                                <button key={k} disabled={isAnswered} onClick={() => handleAnswerClick(i, k)} className={cls}>
                                  <div className="mcq-letter">{k}</div>
                                  <div className="mcq-text">{v}</div>
                                </button>
                              );
                            })}
                          </div>
                          <AnimatePresence>
                            {isAnswered && (
                              <motion.div initial={{ opacity: 0, height: 0, marginTop: 0 }} animate={{ opacity: 1, height: 'auto', marginTop: 24 }} style={{ overflow: 'hidden' }}>
                                <div style={{ padding: '20px 24px', background: 'var(--bg-secondary)', borderLeft: '3px solid var(--accent-cyan)', borderRadius: '0 var(--radius-sm) var(--radius-sm) 0', fontSize: '0.95rem', color: 'var(--text-secondary)' }}>
                                  <h4 style={{ color: 'var(--accent-cyan)', display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px', fontSize: '0.95rem', fontWeight: 700, fontFamily: 'Space Grotesk' }}>
                                    <Target size={16} strokeWidth={2.5} /> Explanation
                                  </h4>
                                  <p style={{ lineHeight: 1.7 }}>{q.explanation}</p>
                                </div>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </motion.div>
                      );
                    })}
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'center', marginTop: '60px' }}>
                    <button onClick={handleSubmitQuiz} className="btn btn-success" style={{ padding: '18px 40px', fontSize: '1.05rem' }}>
                      <CheckCircle size={20} strokeWidth={2.5} /> Submit Answers
                    </button>
                  </div>
                </>
              )}

              {notes && (
                <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }}>
                  <div style={{ marginBottom: '32px' }}>
                    <h2 className="section-heading">Short Notes</h2>
                    <p className="section-subtitle">AI-generated study notes from your document.</p>
                  </div>
                  <div className="card-static" style={{ padding: '36px' }}>
                    <h3 style={{ fontSize: '1.4rem', fontWeight: 700, marginBottom: '8px', fontFamily: 'Space Grotesk', color: 'var(--accent-indigo)' }}>
                      {notes.title || 'Document Notes'}
                    </h3>
                    {notes.summary && (
                      <div style={{ padding: '16px 20px', background: 'rgba(99,102,241,0.06)', border: '1px solid rgba(99,102,241,0.15)', borderRadius: 'var(--radius-md)', marginBottom: '28px', fontSize: '0.95rem', lineHeight: 1.7, color: 'var(--text-secondary)', fontStyle: 'italic' }}>
                        {notes.summary}
                      </div>
                    )}
                    {notes.sections?.map((section, si) => (
                      <div key={si} style={{ marginBottom: '24px' }}>
                        <h4 style={{ fontSize: '1.05rem', fontWeight: 700, fontFamily: 'Space Grotesk', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--accent-cyan)' }}>
                          <ChevronRight size={18} strokeWidth={2.5} /> {section.heading}
                        </h4>
                        <ul style={{ listStyle: 'none', padding: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
                          {section.points?.map((point, pi) => (
                            <li key={pi} style={{ padding: '10px 16px', background: 'var(--bg-secondary)', borderRadius: 'var(--radius-sm)', fontSize: '0.92rem', lineHeight: 1.6, color: 'var(--text-primary)', borderLeft: '3px solid var(--border-default)' }}>
                              {point}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </motion.div>
              )}

              {keywords.length > 0 && (
                <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }}>
                  <div style={{ marginBottom: '32px' }}>
                    <h2 className="section-heading">Key Terms</h2>
                    <p className="section-subtitle">Important terms and concepts from your document.</p>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '16px' }}>
                    {keywords.map((kw, i) => (
                      <motion.div key={i} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} className="card-static" style={{ padding: '24px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '10px' }}>
                          <h4 style={{ fontSize: '1rem', fontWeight: 700, fontFamily: 'Space Grotesk', color: 'var(--accent-amber)' }}>{kw.term}</h4>
                          <div style={{ display: 'flex', gap: '2px', flexShrink: 0, marginLeft: '10px' }}>
                            {[1, 2, 3, 4, 5].map(s => (
                              <Star key={s} size={12} fill={s <= kw.importance ? 'var(--accent-amber)' : 'transparent'} color={s <= kw.importance ? 'var(--accent-amber)' : 'var(--border-default)'} />
                            ))}
                          </div>
                        </div>
                        <p style={{ fontSize: '0.88rem', lineHeight: 1.6, color: 'var(--text-secondary)' }}>{kw.definition}</p>
                      </motion.div>
                    ))}
                  </div>
                </motion.div>
              )}
            </section>
          )}
        </main>
      </div>

      {/* ════ FOOTER ════ */}
      <footer style={{ textAlign: 'center', padding: '48px 24px 36px', borderTop: '1px solid var(--border-subtle)', background: 'var(--bg-primary)', color: 'var(--text-tertiary)', position: 'relative', zIndex: 10 }}>
        <div style={{ maxWidth: '600px', margin: '0 auto' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', marginBottom: '12px' }}>
            <BrainCircuit size={22} color="var(--accent-indigo)" />
            <span style={{ fontSize: '1.2rem', fontWeight: 700, fontFamily: 'Space Grotesk', color: 'var(--text-primary)' }}>QuizGen</span>
          </div>
          <p style={{ fontSize: '0.9rem', marginBottom: '6px' }}>Built by <span style={{ fontWeight: 700, color: 'var(--accent-indigo)' }}>Vidisha</span></p>
          <p style={{ fontSize: '0.8rem', opacity: 0.6 }}>React + Framer Motion + Flask</p>
        </div>
      </footer>
    </>
  );
}
