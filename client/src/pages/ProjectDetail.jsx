import { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { projectAPI, milestoneAPI, auditAPI, authAPI } from '../services/api';
import { FiMapPin, FiClock, FiShield, FiFileText, FiImage, FiTrendingUp, FiActivity, FiDollarSign } from 'react-icons/fi';
import { jsPDF } from 'jspdf';
import { useAuth } from '../context/AuthContext';

export default function ProjectDetail() {
    const { id } = useParams();
    const { user } = useAuth();
    const navigate = useNavigate();
    const [project, setProject] = useState(null);
    const [milestones, setMilestones] = useState([]);
    const [contractors, setContractors] = useState([]);
    const [showAssignModal, setShowAssignModal] = useState(false);
    const [reportFile, setReportFile] = useState(null);
    const [progressFile, setProgressFile] = useState(null);
    const [loading, setLoading] = useState(true);
    const [showExpenseModal, setShowExpenseModal] = useState(false);
    const [showVerifyModal, setShowVerifyModal] = useState(false);
    const [showReleaseModal, setShowReleaseModal] = useState(false);
    const [releaseForm, setReleaseForm] = useState({ accountNumber: '', ifscCode: '', bankName: '' });
    const [selectedExp, setSelectedExp] = useState(null);
    const [lightboxUrl, setLightboxUrl] = useState(null);
    const [verifyForm, setVerifyForm] = useState({ verified: true, remarks: '', photo: null });
    const [feedbackForm, setFeedbackForm] = useState({ rating: 0, comment: '', photo: null });
    const [submittingFeedback, setSubmittingFeedback] = useState(false);
    const [lockedGps, setLockedGps] = useState(null);
    const [gpsPhotoCoords, setGpsPhotoCoords] = useState(null);
    const [gpsStatus, setGpsStatus] = useState('');
    const [gpsPhotoChecked, setGpsPhotoChecked] = useState(false);
    const [isTampered, setIsTampered] = useState(false);
    const [expenseForm, setExpenseForm] = useState({ 
        date: new Date().toISOString().split('T')[0], 
        invoiceDate: new Date().toISOString().split('T')[0],
        amount: '', material: '', vendor: '', remarks: '',
        invoice: null, progressPhoto: null
    });

    const CATEGORY_MATERIALS = {
        road: ['Asphalt/Bitumen','Gravel/Crushed Stone','Concrete','Sand','Cement','Steel Rebar','Labour/Wages','Machinery Rental'],
        water_supply: ['PVC/HDPE Pipes','Valves/Fittings','Pumps/Motors','Cement','Sand','Labour/Wages','Excavator Rental'],
        sanitation: ['Concrete Pipes','Manhole Covers','Cement','Sand','Bricks','Labour/Wages'],
        electricity: ['Cables/Wires','Transformers','Poles','Streetlights/LEDs','Switchgears','Labour/Wages'],
        park: ['Plants/Trees','Soil/Fertilizer','Paving Stones','Fencing/Gates','Benches/Play Equipment','Lighting','Labour/Wages'],
        building: ['Cement','Steel Rebar','Bricks/Blocks','Sand','Gravel','Wood/Plywood','Glass/Windows','Labour/Wages'],
        bridge: ['Steel Girders','Concrete','High-grade Cement','Cables','Scaffolding','Labour/Wages','Heavy Machinery'],
        drainage: ['Concrete Pipes','Cement','Sand','Steel Grates','Bricks','Labour/Wages','Excavator Rental'],
        other: ['General Materials','Labour/Wages','Machinery','Miscellaneous']
    };

    useEffect(() => { loadData(); }, [id]);

    const loadData = async () => {
        try {
            const [projRes, msRes] = await Promise.all([
                projectAPI.getById(id),
                milestoneAPI.getAll({ project: id }),
            ]);
            setProject(projRes.data.project);
            setIsTampered(projRes.data.isTampered || false);
            setMilestones(msRes.data.milestones || []);
        } catch (err) { console.error(err); } finally { setLoading(false); }
    };

    
    const handleFeedbackSubmit = async (e) => {
        e.preventDefault();
        if (feedbackForm.rating === 0) return alert('Please select a rating.');
        setSubmittingFeedback(true);
        const submitData = async (coords) => {
            const formData = new FormData();
            formData.append('rating', feedbackForm.rating);
            formData.append('comment', feedbackForm.comment);
            if (coords) formData.append('gpsLocation', JSON.stringify(coords));
            if (feedbackForm.photo) formData.append('photo', feedbackForm.photo);
            
            try {
                await projectAPI.submitFeedback(id, formData);
                setFeedbackForm({ rating: 0, comment: '', photo: null });
                loadData();
                alert('Feedback submitted successfully!');
            } catch (err) {
                alert(err.response?.data?.message || 'Error submitting feedback');
            } finally {
                setSubmittingFeedback(false);
            }
        };

        if (feedbackForm.photo) {
            if (!navigator.geolocation) {
                setSubmittingFeedback(false);
                return alert('Browser GPS is required for site photo.');
            }
            navigator.geolocation.getCurrentPosition(
                (pos) => submitData({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
                () => { setSubmittingFeedback(false); alert('Allow browser location access before uploading site photo.'); },
                { enableHighAccuracy: true, maximumAge: 0 }
            );
        } else {
            submitData(null);
        }
    };
    
    const handleApprove = async () => {
        if (isTampered) {
            return alert("🔒 ACTION FROZEN: This project budget has been tampered! Budget processing is blocked for security investigation.");
        }
        const allocatedBudget = prompt(`Enter Allocated Budget for this project (Proposed: ₹${(project.estimatedBudget || 0).toLocaleString()}):`, project.estimatedBudget);
        if (allocatedBudget === null) return;

        try {
            await projectAPI.approve(id, { 
                allocatedBudget: Number(allocatedBudget), 
                remarks: `Project approved and budget allocated.` 
            });
            alert(`✅ PROJECT APPROVED!\n\nAllocated Budget: ₹${Number(allocatedBudget).toLocaleString()}\n\nContractors can now claim the project.`);
            loadData();
        } catch (err) { 
            console.error('Approve error:', err);
            alert(`Approval Error: ${err.response?.data?.message || err.message || 'Unknown error'}`); 
        }
    };

    const handleReject = async () => {
        if (isTampered) {
            return alert("🔒 ACTION FROZEN: This project budget has been tampered! Budget processing is blocked for security investigation.");
        }
        const reason = prompt('Enter reason for rejection:');
        if (reason === null) return;
        try {
            await projectAPI.reject(id, { remarks: reason });
            loadData();
            alert(`Project proposal rejected.`);
        } catch (err) {
            console.error('Rejection error:', err);
            alert(`Rejection Error: ${err.response?.data?.message || err.message}`);
        }
    };

    const handleFinalBillDecision = async (approved) => {
        const activeBill = project.finalBills?.find((bill) => bill.active);
        if (!activeBill) return alert('There is no active final bill to review.');
        const remarks = approved ? '' : prompt('Reason for rejection (required):');
        if (!approved && !remarks) return;
        const correctionRequired = !approved && window.confirm('Allow the contractor to submit one corrected final bill?');
        try {
            await projectAPI.decideFinalBill(id, { approved, correctionRequired, remarks });
            loadData();
        } catch (err) {
            alert(err.response?.data?.message || 'Could not record the final-bill decision.');
        }
    };

    const handleReleaseFinalBill = async () => {
        const amountInput = prompt('Enter release amount (₹):');
        if (!amountInput) return;
        const accountNumber = prompt('Enter contractor bank account number:');
        if (!accountNumber) return;
        const ifscCode = prompt('Enter contractor IFSC code:');
        if (!ifscCode) return;
        try {
            await projectAPI.releaseFinalBill(id, { amount: Number(amountInput), accountNumber, ifscCode });
            alert('✅ Final bill payment released successfully!');
            loadData();
        } catch (err) {
            const msg = err.response?.data?.message || 'Could not release the final bill payment.';
            alert(err.response?.data?.tampered ? `🚨 ${msg}` : msg);
            loadData();
        }
    };

    const openAssign = async () => {
        try {
            const res = await authAPI.getUsers('contractor');
            setContractors(res.data.users || []);
            setShowAssignModal(true);
        } catch (e) { }
    };

    const handleAssign = async (contractorId) => {
        try {
            await projectAPI.assign(id, {
                contractorId,
                startDate: new Date(),
                expectedEndDate: new Date(Date.now() + 180 * 86400000),
            });
            setShowAssignModal(false);
            loadData();
        } catch (err) { 
            console.error('Assign error:', err);
            alert(`Assign Error: ${err.response?.data?.message || err.message || 'Unknown error'}`); 
        }
    };

    const gpsDecimalPD = (dms, ref) => {
        if (!Array.isArray(dms) || dms.length < 3) return NaN;
        const dec = dms[0] + dms[1] / 60 + dms[2] / 3600;
        return ['S', 'W'].includes(ref) ? -dec : dec;
    };

    const gpsDistPD = (a, b) => {
        if (!a || !b || !Number.isFinite(a.lat) || !Number.isFinite(b.lat)) return Infinity;
        const latM = (a.lat - b.lat) * 111320;
        const lngM = (a.lng - b.lng) * 111320 * Math.cos(b.lat * Math.PI / 180);
        return Math.hypot(latM, lngM);
    };

    const lockSiteGps = () => {
        if (!navigator.geolocation) return alert('GPS is not supported by your browser.');
        setGpsStatus('📍 Locking site GPS location…');
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
                setLockedGps(coords);
                setGpsPhotoChecked(false);
                setGpsPhotoCoords(null);
                setGpsStatus(`✅ GPS locked: ${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)} — now upload a GPS Camera photo.`);
            },
            () => setGpsStatus('⚠️ Location access denied. Please allow GPS in your browser.'),
            { enableHighAccuracy: true, maximumAge: 0 }
        );
    };

    const checkSitePhoto = async (e) => {
        const photo = e.target.files?.[0] || null;
        setProgressFile(photo);
        setGpsPhotoChecked(false);
        setGpsPhotoCoords(null);
        if (!photo) { setGpsStatus(lockedGps ? `✅ GPS locked: ${lockedGps.lat.toFixed(4)}, ${lockedGps.lng.toFixed(4)} — now upload a GPS Camera photo.` : ''); return; }
        if (!lockedGps) { setGpsStatus('⚠️ Please lock the GPS location first before uploading the photo.'); return; }
        setGpsStatus('🔍 Checking photo GPS…');
        try {
            let coords = { lat: NaN, lng: NaN };
            try {
                const { default: EXIF } = await import('exif-js');
                coords = await new Promise(resolve => EXIF.getData(photo, function () {
                    resolve({ lat: gpsDecimalPD(EXIF.getTag(this, 'GPSLatitude'), EXIF.getTag(this, 'GPSLatitudeRef') || 'N'), lng: gpsDecimalPD(EXIF.getTag(this, 'GPSLongitude'), EXIF.getTag(this, 'GPSLongitudeRef') || 'E') });
                }));
            } catch { }
            if (!Number.isFinite(coords.lat) || !Number.isFinite(coords.lng)) {
                try {
                    const { recognize } = await import('tesseract.js');
                    const text = (await recognize(photo, 'eng'))?.data?.text || '';
                    coords = {
                        lat: Number(text.match(/(?:lat(?:itude)?)\s*[:\-]?\s*([+\-]?\d{1,2}(?:\.\d+)?)/i)?.[1] || text.match(/([+\-]?\d{1,2}\.\d+)\s*(?:°|[NS])/i)?.[1]),
                        lng: Number(text.match(/(?:lon(?:gitude)?|lng)\s*[:\-]?\s*([+\-]?\d{1,3}(?:\.\d+)?)/i)?.[1] || text.match(/([+\-]?\d{1,3}\.\d+)\s*(?:°|[EW])/i)?.[1])
                    };
                } catch { }
            }
            if (!Number.isFinite(coords.lat) || !Number.isFinite(coords.lng)) {
                setGpsPhotoCoords(null);
                setGpsPhotoChecked(false);
                return setGpsStatus('❌ No GPS coordinates found in this photo. Please upload a valid GPS Camera photo.');
            }
            setGpsPhotoCoords(coords);
            const dist = gpsDistPD(coords, lockedGps);
            const distDisplay = Number.isFinite(dist) ? Math.round(dist) : 0;
            if (dist > 500) {
                setGpsPhotoChecked(false);
                return setGpsStatus(`❌ Invalid photo location (${distDisplay} m away — must be within 500 m of locked site GPS).`);
            }
            setGpsPhotoChecked(true);
            setGpsStatus(`✅ Photo GPS verified — ${distDisplay} m from locked site location.`);
        } catch {
            setGpsPhotoCoords(null);
            setGpsPhotoChecked(false);
            setGpsStatus('❌ Could not verify photo GPS. Please upload a valid GPS Camera photo.');
        }
    };

    const handleUpdateStatus = async (status) => {
        if (!progressFile) return alert('Upload the GPS-tagged work photo first.');
        if (!lockedGps) return alert('Please lock the site GPS location first by clicking "📍 Lock Site GPS".');
        if (!gpsPhotoChecked) return alert('Please wait for GPS photo verification to complete.');
        const remarks = prompt('Site visit / completion remarks:');

        const submitStatus = async (coords) => {
            const formData = new FormData();
            formData.append('status', status);
            formData.append('remarks', remarks || '');
            formData.append('gpsLocation', JSON.stringify(coords));
            if (reportFile) formData.append('report', reportFile);
            if (progressFile) formData.append('progressPhoto', progressFile);
            await projectAPI.updateStatus(id, formData);
            setReportFile(null);
            setProgressFile(null);
            setLockedGps(null);
            setGpsPhotoCoords(null);
            setGpsPhotoChecked(false);
            setGpsStatus('');
            loadData();
        };

        try {
            await submitStatus(gpsPhotoCoords || lockedGps);
        } catch (err) {
            alert(err.response?.data?.message || 'Error updating status');
        }
    };


    // imageUrl is the original citizen complaint photo; never substitute a
    // contractor/engineer progress image into the Before panel.
    const beforePhotoUrl = project?.imageUrl || null;
    const afterPhotoUrl = project?.contractorCompletionPhotoUrl || (project?.progressPhotos?.length ? project.progressPhotos[project.progressPhotos.length - 1].url : null);
    const budgetProofUrl = project?.budgetEstimateProofUrl ? (project.budgetEstimateProofUrl.startsWith('http') ? project.budgetEstimateProofUrl : `${window.location.origin}${project.budgetEstimateProofUrl}`) : null;

    const openBudgetProof = () => {
        // Older demo records sometimes have a GPS image in this field. Never
        // present that image as a budget document; open real PDFs only.
        if (budgetProofUrl && /\.pdf(?:$|[?#])/i.test(budgetProofUrl)) {
            window.open(budgetProofUrl, '_blank', 'noopener,noreferrer');
            return;
        }
        if (!project) return;
        const doc = new jsPDF();
        doc.setFontSize(18); doc.text('UrbanHelix — Budget Allocation', 20, 22);
        doc.setFontSize(12);
        doc.text(`Project: ${project.title || 'Untitled project'}`, 20, 38);
        doc.text(`Project code: ${project.projectCode || 'N/A'}`, 20, 48);
        doc.text(`Location: ${project.location?.area || ''}, Ward ${project.location?.wardNo || project.location?.ward || 'N/A'}`, 20, 58);
        doc.text(`Proposed budget: Rs. ${Number(project.estimatedBudget || 0).toLocaleString('en-IN')}`, 20, 72);
        doc.text(`Allocated budget: Rs. ${Number(project.allocatedBudget || 0).toLocaleString('en-IN')}`, 20, 82);
        doc.text(`Status: ${project.status || 'N/A'}`, 20, 92);
        doc.text('This document contains the approved budget record.', 20, 112);
        window.open(URL.createObjectURL(doc.output('blob')), '_blank', 'noopener,noreferrer');
    };

    const formatCurrency = (amt) => {
        if (!amt) return '₹0';
        if (amt >= 10000000) return `₹${(amt / 10000000).toFixed(1)} Cr`;
        if (amt >= 100000) return `₹${(amt / 100000).toFixed(1)} L`;
        return `₹${amt.toLocaleString()}`;
    };



    const handleVerifyExpense = async (e) => {
        e.preventDefault();
        if (verifyForm.verified && !verifyForm.photo) {
            alert('Physical verification photo is mandatory for approval!');
            return;
        }

        const formData = new FormData();
        formData.append('verified', verifyForm.verified);
        formData.append('remarks', verifyForm.remarks);
        if (verifyForm.photo) formData.append('verificationPhoto', verifyForm.photo);

        try {
            await projectAPI.verifyExpenditure(id, selectedExp._id, formData);
            setShowVerifyModal(false);
            setVerifyForm({ verified: true, remarks: '', photo: null });
            loadData();
        } catch (err) { 
            console.error('Verify error:', err);
            alert(`Verify Error: ${err.response?.data?.message || err.message || 'Unknown error'}`); 
        }
    };

    const handleReleasePayment = async (expId) => {
        if (!releaseForm.accountNumber || !releaseForm.ifscCode) {
            alert('Please enter Bank Account Number and IFSC Code!');
            return;
        }
        if (!window.confirm(`Release ₹${formatCurrency(selectedExp?.amount)} to A/C ${releaseForm.accountNumber}?`)) return;

        try {
            await projectAPI.releaseExpenditure(id, expId, releaseForm);
            setShowReleaseModal(false);
            setReleaseForm({ accountNumber: '', ifscCode: '', bankName: '' });
            loadData();
        } catch (err) { 
            console.error('Release error:', err);
            alert(`Release Error: ${err.response?.data?.message || err.message || 'Unknown error'}`); 
        }
    };

    const handleLogExpense = async (e) => {
        e.preventDefault();
        if (expenseForm.date !== expenseForm.invoiceDate) {
            alert('CRITICAL: Expenditure date must exactly match the invoice date!');
            return;
        }
        if (!expenseForm.invoice) { alert('Invoice/bill upload is mandatory!'); return; }
        if (!expenseForm.progressPhoto) { alert('Geo-tagged progress photo is mandatory!'); return; }

        const remaining = (project.allocatedBudget || project.estimatedBudget) - project.spentBudget;
        if (Number(expenseForm.amount) > remaining) {
            alert(`Amount ₹${Number(expenseForm.amount).toLocaleString()} exceeds remaining budget ₹${remaining.toLocaleString()}!`);
            return;
        }

        const formData = new FormData();
        formData.append('date', expenseForm.date);
        formData.append('invoiceDate', expenseForm.invoiceDate);
        formData.append('amount', expenseForm.amount);
        formData.append('material', expenseForm.material);
        formData.append('vendor', expenseForm.vendor);
        formData.append('remarks', expenseForm.remarks);
        formData.append('invoice', expenseForm.invoice);
        formData.append('progressPhoto', expenseForm.progressPhoto);

        try {
            await projectAPI.logExpenditure(id, formData);
            setShowExpenseModal(false);
            setExpenseForm({ date: new Date().toISOString().split('T')[0], invoiceDate: new Date().toISOString().split('T')[0], amount: '', material: '', vendor: '', remarks: '', invoice: null, progressPhoto: null });
            loadData();
        } catch (err) { alert(err.response?.data?.message || 'Error logging expense'); }
    };

    if (loading) return <div className="loading"><div className="spinner"></div> Loading...</div>;
    if (!project) return <div className="empty-state">Project not found</div>;

    const progress = project.allocatedBudget > 0 ? Math.round((project.spentBudget / project.allocatedBudget) * 100) : 0;

    return (
        <div>
            <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                        <span className="badge badge-pending" style={{ fontSize: '10px' }}>ID: {project._id.substring(0, 8).toUpperCase()}</span>
                        {['engineer', 'admin', 'financial_officer'].includes(user?.role) && project.projectCode && (
                            <span className="badge" style={{ fontSize: '14px', background: 'rgba(255,59,59,0.1)', color: '#ff3b3b', fontWeight: 900, border: '1px solid #ff3b3b' }}>🔑 CODE: {project.projectCode}</span>
                        )}
                        {['citizen', 'admin'].includes(user?.role) && (
                            <span className="tx-tag">⛓️ Verified on Blockchain</span>
                        )}
                    </div>
                    <h1 className="page-title">{project.title}</h1>
                    <p className="page-subtitle"><FiMapPin /> {project.location?.address}, Ward {project.location?.wardNo}: {project.location?.ward} • {project.category?.replace('_', ' ')}</p>
                </div>
                <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '4px' }}>Current Status</div>
                    <span className={`status-badge ${project.status}`} style={{ fontSize: '14px', padding: '6px 16px' }}>{project.status?.replace('_', ' ')}</span>
                </div>
            </div>
            
            {isTampered && (
                <div className="glass-card" style={{ background: 'rgba(239, 68, 68, 0.1)', border: '1px solid #ef4444', marginBottom: '20px', padding: '15px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', color: '#ef4444' }}>
                        <span style={{ fontSize: '24px' }}>🚨</span>
                        <div>
                            <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700 }}>🔴 TAMPER DETECTED: AUDIT FAILED — UNDER INVESTIGATION</h3>
                            <p style={{ margin: '4px 0 0', fontSize: '13px', opacity: 0.9 }}>
                                The cryptographic hashes for this project's records do not match the immutable ledger. 
                                Budget or expenditure values may have been altered outside the authorized workflow.
                                This project has been flagged for immediate investigation by Citizens and the Administration.
                            </p>
                        </div>
                    </div>
                </div>
            )}

            {/* Prominent Assign Contractor Banner for Engineers */}
            {['engineer', 'admin'].includes(user?.role) && project.status === 'approved' && !project.contractor && (
                <div className="glass-card" style={{ marginBottom: '20px', padding: '20px 24px', background: 'linear-gradient(135deg, rgba(59,130,246,0.15), rgba(16,185,129,0.1))', border: '2px solid rgba(59,130,246,0.4)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                        <span style={{ fontSize: '36px' }}>👷</span>
                        <div>
                            <div style={{ fontWeight: 800, fontSize: '17px', color: 'var(--text-primary)', marginBottom: '4px' }}>Action Required: Assign a Contractor</div>
                            <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>This project has been approved by Finance. Please assign a contractor to begin execution.</div>
                            <div style={{ fontSize: '12px', color: 'var(--accent-blue)', marginTop: '4px', fontWeight: 600 }}>
                                🔑 Project Code: <span style={{ letterSpacing: '1px' }}>{project.projectCode}</span> — Share this with the assigned contractor.
                            </div>
                        </div>
                    </div>
                    <button className="btn btn-primary" onClick={openAssign} style={{ fontWeight: 800, fontSize: '15px', padding: '12px 28px', whiteSpace: 'nowrap' }}>
                        👷 Assign Contractor
                    </button>
                </div>
            )}

            {/* Quick Actions Bar */}
            {(['engineer', 'admin', 'financial_officer'].includes(user?.role) || (user?.role === 'contractor' && project.contractor?._id === user?._id)) && (
                <div className="glass-card" style={{ marginBottom: '20px', padding: '12px 20px', display: 'flex', alignItems: 'center', gap: '15px' }}>
                    <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)' }}>ACTIONS:</span>
                    {user?.role === 'admin' && (
                        <>
                            {budgetProofUrl && <button className="btn btn-outline btn-sm" onClick={openBudgetProof}>View Budget PDF</button>}
                            {isTampered ? (
                                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                                    <button className="btn btn-sm" disabled style={{ opacity: 0.8, cursor: 'not-allowed', background: '#dc2626', color: '#ffffff', borderColor: '#b91c1c', fontWeight: 700 }}>
                                        🔒 Proceed Frozen
                                    </button>
                                    <span style={{ fontSize: '11px', fontWeight: 800, color: '#ef4444', background: 'rgba(239, 68, 68, 0.1)', padding: '5px 12px', borderRadius: '8px', border: '1px solid rgba(239, 68, 68, 0.3)' }}>
                                        ⚠️ PROCEED FROZEN: Budget has been tampered! Action blocked for security investigation.
                                    </span>
                                </div>
                            ) : project.budgetPassed ? (
                                <span style={{ fontSize: '12px', fontWeight: 700, background: '#dcfce7', color: '#166534', padding: '4px 12px', borderRadius: '12px', border: '1px solid #86efac', whiteSpace: 'nowrap' }}>
                                    ✅ Budget Passed {project.contractor?.name ? '(' + project.contractor.name + ')' : ''}
                                </span>
                            ) : project.status === 'rejected' ? (
                                <span style={{ fontSize: '12px', fontWeight: 700, background: '#fee2e2', color: '#991b1b', padding: '4px 12px', borderRadius: '12px', border: '1px solid #fca5a5', whiteSpace: 'nowrap' }}>
                                    ❌ Budget Rejected
                                </span>
                            ) : project.status === 'proposed' ? (
                                <>
                                    <button className="btn btn-success btn-sm" onClick={handleApprove}>Proceed</button>
                                    <button className="btn btn-danger btn-sm" onClick={handleReject}>Reject</button>
                                </>
                            ) : (
                                <span style={{ fontSize: '12px', fontWeight: 700, background: '#e0f2fe', color: '#0369a1', padding: '4px 12px', borderRadius: '12px', border: '1px solid #7dd3fc', whiteSpace: 'nowrap' }}>
                                    ✅ {project.status.charAt(0).toUpperCase() + project.status.slice(1).replace('_', ' ')}
                                </span>
                            )}
                        </>
                    )}
                    {['engineer', 'admin'].includes(user?.role) && ['approved', 'in_progress'].includes(project.status) && !project.contractor && (
                        <button className="btn btn-primary" onClick={openAssign} style={{ fontWeight: 700, fontSize: '14px', padding: '8px 20px' }}>👷 Assign Contractor</button>
                    )}
                    {['engineer', 'admin'].includes(user?.role) && project.status === 'approved' && project.contractor && (
                        <button className="btn btn-outline btn-sm" onClick={openAssign}>🔄 Reassign Contractor</button>
                    )}
                    {(user?.role === 'engineer' || (user?.role === 'contractor' && project.contractor?._id === user?._id)) &&
                        ['approved', 'in_progress', 'verification'].includes(project.status) && (
                            <div style={{ border: '1px solid #fbbf24', borderRadius: '12px', background: '#fffbeb', padding: '14px', marginTop: '8px', width: '100%' }}>
                                <div style={{ fontSize: '12px', fontWeight: 700, color: '#92400e', marginBottom: '10px' }}>
                                    📍 GPS Site Verification (mandatory for security)
                                </div>

                                {/* Step 1: Lock GPS */}
                                <button
                                    type="button"
                                    className="btn btn-outline"
                                    onClick={lockSiteGps}
                                    style={{ width: '100%', marginBottom: '10px', fontWeight: 700, borderColor: lockedGps ? '#059669' : undefined, color: lockedGps ? '#059669' : undefined }}
                                >
                                    {lockedGps
                                        ? `✅ GPS Locked: ${lockedGps.lat.toFixed(4)}, ${lockedGps.lng.toFixed(4)}`
                                        : '📍 Step 1 — Lock Site GPS Location'}
                                </button>

                                {/* Step 2: GPS-tagged photo */}
                                <div className="form-group" style={{ marginBottom: '8px' }}>
                                    <label className="form-label" style={{ fontSize: '11px', marginBottom: '4px' }}>
                                        {user?.role === 'contractor' ? 'Step 2 — GPS-tagged finished-work photo' : 'Step 2 — GPS-tagged Site Engineer verification photo'}
                                    </label>
                                    <input type="file" accept="image/*" capture="environment" onChange={checkSitePhoto} style={{ fontSize: '11px' }} />
                                </div>

                                {/* GPS status message */}
                                {gpsStatus && (
                                    <div style={{ fontSize: '12px', fontWeight: 700, marginBottom: '10px', color: gpsStatus.startsWith('✅') ? '#047857' : gpsStatus.startsWith('⚠️') ? '#b45309' : '#1d4ed8' }}>
                                        {gpsStatus}
                                    </div>
                                )}

                                {/* Bill/Report PDF (engineer only) */}
                                {user?.role !== 'contractor' && (
                                    <div className="form-group" style={{ marginBottom: '10px' }}>
                                        <label className="form-label" style={{ fontSize: '11px', marginBottom: '4px' }}>Bill / Report PDF (optional)</label>
                                        <input type="file" accept=".pdf" onChange={(e) => setReportFile(e.target.files[0])} style={{ fontSize: '11px' }} />
                                    </div>
                                )}

                                {/* Step 3: Submit button */}
                                {user?.role === 'contractor'
                                    ? <button className="btn btn-primary btn-sm" style={{ width: '100%' }} onClick={() => handleUpdateStatus('verification')}>Step 3 — Submit finished work for engineer verification</button>
                                    : user?.role === 'engineer' && project.status === 'verification'
                                        ? <button className="btn btn-success btn-sm" style={{ width: '100%' }} onClick={() => handleUpdateStatus('completed')}>Step 3 — Verify on site &amp; mark completed</button>
                                        : <button className="btn btn-outline btn-sm" style={{ width: '100%' }} onClick={() => handleUpdateStatus('in_progress')}>Step 3 — Upload ongoing work update</button>
                                }
                            </div>
                        )}

                    {user?.role === 'admin' && (
                        <>
                            {project.finalBills?.some((bill) => bill.active && (bill.status === 'engineer_verified' || (bill.status === 'submitted' && project.status === 'completed'))) && <>
                                <button className="btn btn-success btn-sm" onClick={() => handleFinalBillDecision(true)}>Approve final bill</button>
                                <button className="btn btn-danger btn-sm" onClick={() => handleFinalBillDecision(false)}>Reject final bill</button>
                            </>}
                            {project.finalBills?.some((bill) => bill.active && bill.status === 'submitted' && project.status !== 'completed') && (
                                <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Awaiting Site Engineer verification</span>
                            )}
                            <button className="btn btn-outline btn-sm">Edit Details</button>
                        </>
                    )}
                </div>
            )}

            <div className="grid-2" style={{ marginBottom: '24px' }}>
                <div className="glass-card">
                    <h3 style={{ fontSize: '15px', fontWeight: 600, marginBottom: '16px' }}>Project Details</h3>
                    <p style={{ color: 'var(--text-secondary)', marginBottom: '16px', fontSize: '14px', lineHeight: 1.6 }}>{project.description}</p>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                        <div>
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Status</div>
                            <span className={`badge badge-${project.status}`}>{project.status?.replace('_', ' ')}</span>
                        </div>
                        <div>
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Priority</div>
                            <span className={`badge badge-${project.priority === 'critical' ? 'rejected' : 'proposed'}`}>{project.priority}</span>
                        </div>
                        <div>
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Proposed By</div>
                            <div style={{ fontSize: '14px', fontWeight: 500 }}>{project.proposedBy?.name || '—'}</div>
                        </div>
                        <div>
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Engineer</div>
                            <div style={{ fontSize: '14px', fontWeight: 500 }}>{project.engineer?.name || '—'}</div>
                        </div>
                        <div>
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Contractor</div>
                            <div style={{ fontSize: '14px', fontWeight: 500 }}>{project.contractor?.name || 'Not Assigned'}</div>
                        </div>
                        <div>
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Location</div>
                            <div style={{ fontSize: '14px', fontWeight: 500 }}>{project.location?.address}, Ward {project.location?.wardNo}: {project.location?.ward}</div>
                        </div>
                    </div>
                </div>

                <div className="glass-card">
                    <h3 style={{ fontSize: '15px', fontWeight: 600, marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <FiDollarSign style={{ color: 'var(--accent-blue)' }} /> Budget & Revisions
                    </h3>
                    <div style={{ display: 'grid', gap: '16px' }}>
                        <div style={{ background: 'rgba(255,255,255,0.02)', padding: '12px', borderRadius: '8px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                                <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Original Estimated Budget</span>
                                <span style={{ fontSize: '15px', fontWeight: 700 }}>{formatCurrency(project.estimatedBudget)}</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Allocated (Revised) Budget</span>
                                <span style={{ fontSize: '18px', fontWeight: 800, color: 'var(--accent-blue)' }}>{formatCurrency(project.allocatedBudget || project.estimatedBudget)}</span>
                            </div>
                        </div>
                        
                        {project.budgetRevisionHistory?.length > 0 && (
                            <div style={{ marginTop: '8px' }}>
                                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '8px' }}>Revision History</div>
                                {project.budgetRevisionHistory.map((rev, idx) => (
                                    <div key={idx} style={{ fontSize: '12px', borderLeft: '2px solid var(--accent-orange)', paddingLeft: '10px', marginBottom: '8px' }}>
                                        <div style={{ fontWeight: 600 }}>Revise to {formatCurrency(rev.newBudget)}</div>
                                        <div style={{ color: 'var(--text-muted)' }}>{rev.reason}</div>
                                        <div style={{ fontSize: '10px', opacity: 0.7 }}>{new Date(rev.timestamp).toLocaleString()}</div>
                                    </div>
                                ))}
                            </div>
                        )}
                        <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
                            {budgetProofUrl && (
                                <button type="button" onClick={openBudgetProof} className="btn btn-outline btn-sm" style={{ flex: 1 }}>
                                    <FiImage /> View Budget PDF
                                </button>
                            )}
                            {project.reportUrl && (
                                <a href={`${project.reportUrl}`} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm" style={{ flex: 1 }}>
                                    <FiFileText /> View Bill / Report
                                </a>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {project.finalBills?.length > 0 && (
                <div className="glass-card" style={{ marginBottom: '24px' }}>
                    <h3 style={{ fontSize: '15px', fontWeight: 700, marginBottom: '10px' }}>Final bill integrity</h3>
                    {project.finalBills.map((bill) => <div key={bill._id} style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', fontSize: '13px', padding: '10px 0', borderTop: '1px solid var(--glass-border)' }}>
                        <span className={`badge badge-${bill.suspicious ? 'rejected' : bill.status === 'approved' ? 'approved' : 'pending'}`}>{bill.suspicious ? 'suspicious' : bill.status.replace('_', ' ')}</span>
                        <strong>{formatCurrency(bill.claimedAmount)}</strong>
                        <span style={{ color: 'var(--text-secondary)' }}>{bill.supplier}</span>
                        {bill.billUrl && <a href={bill.billUrl} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm">View final bill</a>}
                        {user?.role === 'admin' && bill.active && bill.status === 'approved' && !bill.financeReleased && !isTampered && <button className="btn btn-success btn-sm" onClick={handleReleaseFinalBill}>Proceed with fund release</button>}
                        {user?.role === 'admin' && bill.active && bill.status === 'approved' && !bill.financeReleased && isTampered && (
                            <span style={{ fontSize: '11px', fontWeight: 800, color: '#ef4444', background: 'rgba(239,68,68,0.1)', padding: '5px 12px', borderRadius: '8px', border: '1px solid rgba(239,68,68,0.3)' }}>
                                🔒 FUND RELEASE BLOCKED — Budget tampering detected!
                            </span>
                        )}
                        {bill.financeReleased && <span style={{ color: 'var(--accent-green)', fontWeight: 700 }}>Payment released</span>}
                        {bill.tamperReason && <span style={{ color: 'var(--accent-red)', fontWeight: 700 }}>{bill.tamperReason}</span>}
                    </div>)}
                </div>
            )}

            {/* Expenditures List */}
            {project.expenditures && project.expenditures.length > 0 && (
                <div className="section">
                    <div className="section-header">
                        <h2 className="section-title"><FiDollarSign style={{ verticalAlign: 'middle', marginRight: '8px' }} /> Material Expenses — Contractor Submissions</h2>
                    </div>
                    <div className="table-container">
                        <table className="table">
                            <thead>
                                <tr><th>Date</th><th>Vendor</th><th>Amount</th><th>Evidence</th><th>Audit Hash</th>{['citizen', 'admin'].includes(user?.role) && <th>⛓️ Polygon Proof</th>}<th>Status &amp; Actions</th></tr>
                            </thead>
                            <tbody>
                                {project.expenditures.sort((a, b) => new Date(b.date) - new Date(a.date)).map((exp) => (
                                    <tr key={exp._id}>
                                        <td style={{ fontSize: '13px' }}>{new Date(exp.date).toLocaleDateString()}</td>
                                        <td style={{ fontSize: '13px' }}>{exp.vendor}</td>
                                        <td style={{ fontWeight: 600, color: 'var(--accent-red)' }}>{formatCurrency(exp.amount)}</td>
                                        <td>
                                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                                                {exp.invoiceUrl && <button onClick={() => setLightboxUrl(exp.invoiceUrl)} className="tx-tag" style={{ background: 'rgba(59,130,246,0.1)', color: 'var(--accent-blue)', border: 'none', cursor: 'pointer' }}>📄 Bill/PDF</button>}
                                                {exp.progressPhotoUrl && <button onClick={() => setLightboxUrl(exp.progressPhotoUrl)} className="tx-tag" style={{ background: 'rgba(16,185,129,0.1)', color: 'var(--accent-green)', border: 'none', cursor: 'pointer' }}>📸 Cont. Photo</button>}
                                                {exp.verificationPhotoUrl && <button onClick={() => setLightboxUrl(exp.verificationPhotoUrl)} className="tx-tag" style={{ background: 'rgba(251,191,36,0.1)', color: '#fbbf24', border: 'none', cursor: 'pointer' }}>👷 Verify Photo</button>}
                                            </div>
                                        </td>
                                        <td>
                                            <div title={exp.entryHash} style={{ cursor: 'help' }}>
                                                <span className="tx-tag" style={{ background: 'rgba(16,185,129,0.1)', color: 'var(--accent-green)', fontSize: '10px', fontFamily: 'monospace' }}>
                                                    🔒 {exp.entryHash?.substring(0, 16)}...
                                                </span>
                                            </div>
                                        </td>
                                        {['citizen', 'admin'].includes(user?.role) && (
                                        <td>
                                            {exp.txHash ? (
                                                <a href={`https://amoy.polygonscan.com/tx/${exp.txHash}`} target="_blank" rel="noreferrer" className="tx-tag" style={{ background: 'rgba(139, 92, 246, 0.1)', color: '#8b5cf6', textDecoration: 'none' }}>
                                                    ⛓️ View on Polygon
                                                </a>
                                            ) : exp.blockchainStatus === 'failed' ? (
                                                <span className="tx-tag" style={{ background: 'rgba(239, 68, 68, 0.1)', color: '#ef4444' }}>Retrying...</span>
                                            ) : (
                                                <span className="tx-tag" style={{ background: 'rgba(245, 158, 11, 0.1)', color: '#f59e0b' }}>⏳ Pending Block</span>
                                            )}
                                        </td>
                                        )}
                                        <td>
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                                {exp.engineerVerified ? (
                                                    <span className="tx-tag" style={{ background: 'rgba(16,185,129,0.15)', color: 'var(--accent-green)' }}>✅ Verified<br/><span style={{ fontSize: '10px' }}>{exp.verificationRemarks}</span></span>
                                                ) : (
                                                    <span className="tx-tag" style={{ background: 'rgba(251,191,36,0.1)', color: '#fbbf24' }}>⏳ Pending Physical Verification</span>
                                                )}

                                                {/* Engineer Action */}
                                                {(user?.role === 'engineer' || user?.role === 'admin') && !exp.engineerVerified && (
                                                    <button className="btn btn-primary btn-sm" style={{ fontSize: '11px' }} onClick={() => { setSelectedExp(exp); setShowVerifyModal(true); }}>
                                                        Verify Now
                                                    </button>
                                                )}

                                                {/* Finance Action */}
                                                {(user?.role === 'financial_officer' || user?.role === 'admin') && exp.readyForPayment && !exp.financeReleased && (
                                                    <button className="btn btn-accent btn-sm" style={{ fontSize: '11px', background: 'var(--accent-blue)', color: 'white' }} onClick={() => { setSelectedExp(exp); setShowReleaseModal(true); }}>
                                                        💸 Release Amount
                                                    </button>
                                                )}

                                                {exp.financeReleased && (
                                                    <span className="tx-tag" style={{ background: 'rgba(59,130,246,0.15)', color: 'var(--accent-blue)' }}>💳 Paid / Released</span>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {user?.role !== 'citizen' && (<>
            <div className="grid-2" style={{ marginBottom: '24px' }}>
                <div className="glass-card">
                    <h3 style={{ fontSize: '15px', fontWeight: 600, marginBottom: '16px' }}>Visual Evidence</h3>
                    {project.imageUrl ? (
                        <img src={`${project.imageUrl}`} alt="Project" style={{ width: '100%', borderRadius: '12px', border: '1px solid var(--glass-border)' }} />
                    ) : (
                        <div style={{ height: '200px', background: 'rgba(255,255,255,0.03)', borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: '14px' }}>
                            No visual uploads yet
                        </div>
                    )}
                </div>
            </div>
            <div className="section">
                <div className="section-header">
                    <h2 className="section-title"><FiImage style={{ verticalAlign: 'middle', marginRight: '8px' }} /> Construction Visual Proof (Before & After)</h2>
                </div>
                <div className="grid-2" style={{ gap: '16px' }}>
                    {/* Before Image (Original) */}
                    <div className="glass-card" style={{ padding: '12px' }}>
                        <div style={{ fontSize: '12px', fontWeight: 600, marginBottom: '8px', textAlign: 'center' }}>Original Condition (Before)</div>
                        {beforePhotoUrl ? (
                            <img src={beforePhotoUrl} alt="Before" style={{ width: '100%', height: '200px', objectFit: 'cover', borderRadius: '8px' }} />
                        ) : (
                            <div style={{ height: '200px', background: 'rgba(255,255,255,0.03)', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>No before photo</div>
                        )}
                    </div>

                    <div className="glass-card" style={{ padding: '12px', border: '1px solid var(--accent-green)' }}>
                        <div style={{ fontSize: '12px', fontWeight: 600, marginBottom: '8px', textAlign: 'center', color: 'var(--accent-green)' }}>Completed / Site-visit evidence (After)</div>
                        {afterPhotoUrl ? (
                            <img src={afterPhotoUrl} alt="After" style={{ width: '100%', height: '200px', objectFit: 'cover', borderRadius: '8px' }} />
                        ) : (
                            <div style={{ height: '200px', background: 'rgba(255,255,255,0.03)', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>No completed-work photo</div>
                        )}
                    </div>
                </div>
            </div>

            
            </>)}

            {/* CITIZEN PROJECT REVIEW / FEEDBACK */}
            {project.status === 'completed' && (
                <div className="section" style={{ marginTop: '32px' }}>
                    <div className="section-header">
                        <h2 className="section-title" style={{ fontSize: '18px', display: 'flex', alignItems: 'center', gap: '8px' }}>? Citizen Feedback & Reviews</h2>
                    </div>
                    
                    {user?.role === 'citizen' && (
                        <div className="glass-card" style={{ marginBottom: '24px', padding: '24px', background: 'rgba(59,130,246,0.05)', border: '1px solid rgba(59,130,246,0.2)' }}>
                            <h3 style={{ fontSize: '16px', fontWeight: 700, marginBottom: '16px', color: 'var(--accent-blue)' }}>Share your experience</h3>
                            <form onSubmit={handleFeedbackSubmit}>
                                <div className="form-group">
                                    <label className="form-label">How is the completed work? (Rating)</label>
                                    <div style={{ display: 'flex', gap: '8px', fontSize: '28px', cursor: 'pointer' }}>
                                        {[1, 2, 3, 4, 5].map(star => (
                                            <span key={star} onClick={() => setFeedbackForm({...feedbackForm, rating: star})} style={{ color: star <= feedbackForm.rating ? '#fbbf24' : '#cccccc', cursor: 'pointer', transition: 'color 0.15s' }}>
                                                &#9733;
                                            </span>
                                        ))}
                                    </div>
                                </div>
                                <div className="form-group">
                                    <label className="form-label">Write your experience...</label>
                                    <textarea className="form-input" rows="3" placeholder="Is the road condition good? Is the work completed properly?" value={feedbackForm.comment} onChange={e => setFeedbackForm({...feedbackForm, comment: e.target.value})} required></textarea>
                                </div>
                                <div className="form-group">
                                    <label className="form-label">?? Add GPS Photo (Optional)</label>
                                    <input className="form-input" type="file" accept="image/*" capture="environment" onChange={e => setFeedbackForm({...feedbackForm, photo: e.target.files[0]})} />
                                    <small style={{ color: 'var(--text-muted)', fontSize: '11px' }}>Take a picture of the current condition. GPS will be attached automatically.</small>
                                </div>
                                <button type="submit" className="btn btn-primary" disabled={submittingFeedback}>
                                    {submittingFeedback ? 'Submitting...' : 'Submit Feedback'}
                                </button>
                            </form>
                        </div>
                    )}

                    <div className="feedback-list" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                        {project.feedback && project.feedback.length > 0 ? project.feedback.map(fb => (
                            <div key={fb._id} className="glass-card" style={{ padding: '20px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                                    <div style={{ fontWeight: 600 }}>{fb.citizen?.name || 'Citizen'}</div>
                                    <div style={{ color: '#fbbf24', fontSize: '16px' }}>{'?'.repeat(fb.rating)}{'?'.repeat(5 - fb.rating)}</div>
                                </div>
                                <p style={{ fontSize: '14px', color: 'var(--text-primary)', marginBottom: '12px' }}>{fb.comment}</p>
                                {fb.imageUrl && (
                                    <div style={{ marginTop: '12px' }}>
                                        <img src={fb.imageUrl} alt="Feedback" style={{ width: '100%', maxWidth: '300px', borderRadius: '8px', border: '1px solid var(--border-glass)', objectFit: 'cover' }} />
                                    </div>
                                )}
                                {fb.gpsLocation?.lat && (
                                    <div className="tx-tag" style={{ background: 'rgba(16,185,129,0.1)', color: 'var(--accent-green)', display: 'inline-block', marginTop: '12px', fontSize: '12px' }}>
                                        ?? GPS Verified
                                    </div>
                                )}
                                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '12px' }}>
                                    {new Date(fb.createdAt).toLocaleDateString()}
                                </div>
                            </div>
                        )) : (
                            <div className="empty-state">No citizen feedback yet.</div>
                        )}
                    </div>
                </div>
            )}
    
            {/* Milestones */}
            <div className="section">
                <div className="section-header">
                    <h2 className="section-title">Milestones</h2>
                </div>
                {milestones.length > 0 ? (
                    <div className="table-container">
                        <table className="table">
                            <thead>
                                <tr><th>#</th><th>Milestone</th><th>Amount</th><th>Status</th><th>Engineer</th><th>Financial</th></tr>
                            </thead>
                            <tbody>
                                {milestones.map(m => (
                                    <tr key={m._id}>
                                        <td style={{ fontWeight: 600 }}>{m.milestoneNumber}</td>
                                        <td>
                                            <div style={{ fontWeight: 500 }}>{m.title}</div>
                                            <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{m.description}</div>
                                        </td>
                                        <td style={{ fontWeight: 600 }}>{formatCurrency(m.amount)}</td>
                                        <td><span className={`badge badge-${m.status}`}>{m.status?.replace('_', ' ')}</span></td>
                                        <td>{m.engineerApproval?.approved ? <span style={{ color: 'var(--accent-green)' }}>✓ Approved</span> : <span style={{ color: 'var(--text-muted)' }}>Pending</span>}</td>
                                        <td>{m.financialApproval?.approved ? <span style={{ color: 'var(--accent-green)' }}>✓ Approved</span> : <span style={{ color: 'var(--text-muted)' }}>Pending</span>}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ) : <div className="empty-state">No milestones added yet</div>}
            </div>

            {/* Activity Timeline */}
            <div className="section">
                <div className="section-header">
                    <h2 className="section-title"><FiActivity style={{ verticalAlign: 'middle', marginRight: '8px' }} /> Public Activity Timeline</h2>
                    <span className="badge badge-approved">Tamper-Proof History</span>
                </div>
                <div className="glass-card">
                    <div className="activity-timeline-container">
                        {[
                            ...(project.statusHistory || []).map(h => ({ ...h, type: 'status' })),
                            ...(project.budgetRevisionHistory || []).map(r => ({ 
                                status: 'budget_revised', 
                                remarks: `Budget revised from ${formatCurrency(r.oldBudget)} to ${formatCurrency(r.newBudget)}. Reason: ${r.reason}`, 
                                timestamp: r.timestamp,
                                type: 'revision',
                                transactionHash: r.transactionHash
                            })),
                            ...(project.expenditures || []).map(e => ({
                                status: 'expenditure_logged',
                                remarks: `Logged expense: ${formatCurrency(e.amount)} for ${e.material} from ${e.vendor}`,
                                timestamp: e.timestamp || e.date,
                                type: 'expenditure',
                                transactionHash: e.entryHash
                            }))
                        ]
                        .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
                        .map((item, idx) => (
                            <div key={idx} className="timeline-item">
                                <div className="timeline-marker">
                                    <div className={`timeline-dot ${item.type === 'revision' ? 'warning' : 'active'}`}></div>
                                    {idx < 100 && <div className="timeline-line"></div>}
                                </div>
                                <div className="timeline-content-detailed">
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                                        <div>
                                            <span className={`badge badge-${item.status === 'budget_revised' ? 'proposed' : item.status}`} style={{ marginBottom: '6px' }}>
                                                {item.status?.replace('_', ' ')}
                                            </span>
                                            <div style={{ fontSize: '14px', fontWeight: 500, marginBottom: '4px' }}>{item.remarks}</div>
                                        </div>
                                        <div style={{ textAlign: 'right' }}>
                                            <div style={{ fontSize: '12px', fontWeight: 600 }}>{new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                                            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{new Date(item.timestamp).toLocaleDateString()}</div>
                                        </div>
                                    </div>
                                    {item.transactionHash && (
                                        <div className="tx-tag" style={{ marginTop: '8px' }}>🔗 Proof Hash: {item.transactionHash.substring(0, 24)}...</div>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>

            {/* Transparency Section */}
            <div className="section">
                <div className="glass-card" style={{ background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.05), rgba(59, 130, 246, 0.05))', border: '1px solid rgba(16, 185, 129, 0.2)' }}>
                    <div style={{ display: 'flex', gap: '20px', alignItems: 'center' }}>
                        <div style={{ fontSize: '40px' }}>🛡️</div>
                        <div>
                            <h3 style={{ fontSize: '18px', fontWeight: 700, marginBottom: '4px' }}>Transparency Verified by Hashing</h3>
                            <p style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>
                                This project's history is secured using cryptographic hashing. Every update creates a unique digital fingerprint 
                                that cannot be secretly changed. The current project state is verified against the last recorded hash on the blockchain.
                            </p>
                            {project.lastTransactionHash && (
                                <div style={{ marginTop: '12px', fontFamily: 'monospace', fontSize: '12px', color: 'var(--accent-green)', background: 'rgba(0,0,0,0.2)', padding: '8px', borderRadius: '4px' }}>
                                    LATEST PROOF HASH: {project.lastTransactionHash || project.hashChainRecordId}
                                </div>
                            )}
                            <button 
                                className="btn btn-primary" 
                                style={{ marginTop: '16px', background: 'var(--accent-green)', borderColor: 'var(--accent-green)' }}
                                onClick={async () => {
                                    try {
                                        const res = await axios.get(`/api/audit/verify-project/${project._id}`);
                                        if (res.data.valid) {
                                            alert("✅ INTEGRITY VERIFIED: This project matches the official immutable ledger exactly. No tampering detected.");
                                        } else {
                                            const disc = res.data.discrepancies.map(d => `${d.field.toUpperCase()}: Ledger says "${d.ledger}", Database says "${d.current}"`).join('\n');
                                            alert(`🚨 TAMPERING DETECTED!\n\nThe current project data does NOT match the immutable ledger record (#${res.data.sequenceNumber}).\n\nDiscrepancies:\n${disc}`);
                                        }
                                    } catch (err) { alert("Verification failed: " + err.message); }
                                }}
                            >
                                <FiShield style={{ marginRight: '8px' }} /> Verify against Ledger
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            {/* Assign Contractor Modal */}
            {showAssignModal && (
                <div className="modal-overlay" onClick={() => setShowAssignModal(false)}>
                    <div className="modal" onClick={(e) => e.stopPropagation()}>
                        <h3 className="modal-title">Assign Contractor</h3>
                        {contractors.map(c => (
                            <div key={c._id} className="glass-card" style={{ marginBottom: '8px', cursor: 'pointer', padding: '14px' }} onClick={() => handleAssign(c._id)}>
                                <div style={{ fontWeight: 600 }}>{c.name}</div>
                                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{c.email}</div>
                            </div>
                        ))}
                        <button className="btn btn-outline btn-sm" style={{ marginTop: '10px', width: '100%' }} onClick={() => setShowAssignModal(false)}>Cancel</button>
                    </div>
                </div>
            )}

            {/* Log Expense Modal for Contractor */}
            {showExpenseModal && (
                <div className="modal-overlay" onClick={() => setShowExpenseModal(false)}>
                    <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '560px', maxHeight: '90vh', overflowY: 'auto' }}>
                        <h3 className="modal-title">📋 Log Material Expense</h3>
                        <div style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: '8px', padding: '10px 14px', marginBottom: '16px', fontSize: '12px', color: 'var(--accent-red)' }}>
                            ⚠️ All entries are SHA-256 hashed and tamper-proof. Engineer must physically verify before payment is released.
                        </div>

                        {/* Remaining Budget Banner */}
                        <div style={{ background: 'rgba(59,130,246,0.1)', borderRadius: '8px', padding: '8px 14px', marginBottom: '16px', display: 'flex', justifyContent: 'space-between' }}>
                            <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Remaining Budget</span>
                            <span style={{ fontWeight: 700, color: 'var(--accent-blue)' }}>{formatCurrency((project.allocatedBudget || project.estimatedBudget) - project.spentBudget)}</span>
                        </div>

                        <form onSubmit={handleLogExpense}>
                            <div className="grid-2" style={{ gap: '12px' }}>
                                <div className="form-group">
                                    <label className="form-label">Expenditure Date</label>
                                    <input className="form-input" type="date" value={expenseForm.date} onChange={(e) => setExpenseForm({ ...expenseForm, date: e.target.value })} required />
                                </div>
                                <div className="form-group">
                                    <label className="form-label">Invoice Date <span style={{ color: 'var(--accent-red)' }}>(Must Match!)</span></label>
                                    <input className="form-input" type="date" value={expenseForm.invoiceDate} onChange={(e) => setExpenseForm({ ...expenseForm, invoiceDate: e.target.value })} required />
                                </div>
                            </div>
                            {expenseForm.date !== expenseForm.invoiceDate && (
                                <div style={{ color: '#ef4444', fontSize: '12px', marginBottom: '10px', fontWeight: 600 }}>⚠️ Date mismatch! Dates must be identical.</div>
                            )}
                            <div className="form-group">
                                <label className="form-label">📦 Material / Expense Type</label>
                                <input className="form-input" type="text" placeholder="e.g. Cement, Machinery Rental, Labour" value={expenseForm.material} onChange={(e) => setExpenseForm({ ...expenseForm, material: e.target.value })} required />
                            </div>
                            <div className="form-group">
                                <label className="form-label">Vendor / Supplier Name</label>
                                <input className="form-input" type="text" placeholder="e.g. Bharath Steels Ltd." value={expenseForm.vendor} onChange={(e) => setExpenseForm({ ...expenseForm, vendor: e.target.value })} required />
                            </div>
                            <div className="form-group">
                                <label className="form-label">Amount Spent (₹)</label>
                                <input className="form-input" type="number" min="1" max={(project.allocatedBudget || project.estimatedBudget) - project.spentBudget} value={expenseForm.amount} onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })} required />
                                <small style={{ color: 'var(--text-muted)', fontSize: '10px' }}>Max: ₹{((project.allocatedBudget || project.estimatedBudget) - project.spentBudget).toLocaleString()} remaining</small>
                            </div>
                            <div className="form-group">
                                <label className="form-label">📄 Upload Official Invoice / Bill <span style={{ color: 'var(--accent-red)' }}>*Required</span></label>
                                <input className="form-input" type="file" accept="image/*,application/pdf" onChange={(e) => setExpenseForm({ ...expenseForm, invoice: e.target.files[0] })} required />
                                <small style={{ color: 'var(--text-muted)', fontSize: '10px' }}>Bill date must match expenditure date. This will be SHA-256 hashed permanently.</small>
                            </div>
                            <div className="form-group">
                                <label className="form-label">📸 Geo-tagged Site Photo <span style={{ color: 'var(--accent-red)' }}>*Required</span></label>
                                <input className="form-input" type="file" accept="image/*" capture="environment" onChange={(e) => setExpenseForm({ ...expenseForm, progressPhoto: e.target.files[0] })} required />
                                <small style={{ color: 'var(--text-muted)', fontSize: '10px' }}>Take a photo at the work site. Photo location must match the ward.</small>
                            </div>

                            <div className="form-group">
                                <label className="form-label">Remarks (Optional)</label>
                                <input className="form-input" type="text" placeholder="Additional details..." value={expenseForm.remarks} onChange={(e) => setExpenseForm({ ...expenseForm, remarks: e.target.value })} />
                            </div>
                            <div style={{ display: 'flex', gap: '12px', marginTop: '16px' }}>
                                <button type="submit" className="btn btn-primary" disabled={expenseForm.date !== expenseForm.invoiceDate}>
                                    {expenseForm.date !== expenseForm.invoiceDate ? '⚠️ Fix Date Mismatch' : '🔒 Lock & Submit Expense'}
                                </button>
                                <button type="button" className="btn btn-outline" onClick={() => setShowExpenseModal(false)}>Cancel</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
            {/* Finance Release Modal */}
            {showReleaseModal && (
                <div className="modal-overlay">
                    <div className="modal-content glass-card" style={{ maxWidth: '500px' }}>
                        <div className="modal-header">
                            <h2 className="modal-title">💸 Release Payment</h2>
                            <button className="btn-close" onClick={() => setShowReleaseModal(false)}>&times;</button>
                        </div>
                        <div style={{ padding: '20px', background: 'rgba(255,255,255,0.05)', borderRadius: '12px', border: '1px solid var(--border-glass)', marginBottom: '20px' }}>
                            <h4 style={{ color: 'var(--accent-blue)', marginBottom: '16px' }}>🏦 Enter Bank Details</h4>
                            <div className="form-group">
                                <label className="form-label">Bank Name</label>
                                <input className="form-input" value={releaseForm.bankName} onChange={e => setReleaseForm({...releaseForm, bankName: e.target.value})} placeholder="e.g. State Bank of India" />
                            </div>
                            <div className="form-group">
                                <label className="form-label">Account Number</label>
                                <input className="form-input" value={releaseForm.accountNumber} onChange={e => setReleaseForm({...releaseForm, accountNumber: e.target.value})} placeholder="A/C No." />
                            </div>
                            <div className="form-group">
                                <label className="form-label">IFSC Code</label>
                                <input className="form-input" value={releaseForm.ifscCode} onChange={e => setReleaseForm({...releaseForm, ifscCode: e.target.value.toUpperCase()})} placeholder="IFSC Code" />
                            </div>
                            <div style={{ marginTop: '10px', fontSize: '14px', fontWeight: 600 }}>
                                Amount to Release: <span style={{ color: 'var(--accent-red)' }}>{formatCurrency(selectedExp?.amount)}</span>
                            </div>
                        </div>
                        <div style={{ display: 'flex', gap: '12px' }}>
                            <button className="btn btn-primary" onClick={() => selectedExp && handleReleasePayment(selectedExp._id)}>Confirm Release</button>
                            <button className="btn btn-outline" onClick={() => setShowReleaseModal(false)}>Cancel</button>
                        </div>
                    </div>
                </div>
            )}
            {/* Engineer Verify Modal */}
            {showVerifyModal && (
                <div className="modal-overlay">
                    <div className="modal-content glass-card" style={{ maxWidth: '500px' }}>
                        <div className="modal-header">
                            <h2 className="modal-title">🔍 Physical Site Verification</h2>
                            <button className="btn-close" onClick={() => setShowVerifyModal(false)}>&times;</button>
                        </div>
                        <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '20px' }}>
                            Verifying expense for <strong>{selectedExp?.material}</strong> (₹{selectedExp?.amount.toLocaleString()}).
                            <br/>You must upload a live photo taken at the site as proof of inspection.
                        </p>
                        
                        <form onSubmit={handleVerifyExpense}>
                            <div className="form-group">
                                <label className="form-label">Decision</label>
                                <select className="form-select" value={verifyForm.verified} onChange={e => setVerifyForm({...verifyForm, verified: e.target.value === 'true'})}>
                                    <option value="true">✅ Approve & Release for Payment</option>
                                    <option value="false">❌ Reject / Discrepancy Found</option>
                                </select>
                            </div>

                            {verifyForm.verified && (
                                <div className="form-group">
                                    <label className="form-label">📍 Inspection Photo (Mandatory)</label>
                                    <input className="form-input" type="file" accept="image/*" capture="environment" onChange={e => setVerifyForm({...verifyForm, photo: e.target.files[0]})} required />
                                    <small style={{ color: 'var(--text-muted)', fontSize: '11px' }}>Take a photo of the completed work or material at the site.</small>
                                </div>
                            )}

                            <div className="form-group">
                                <label className="form-label">Remarks</label>
                                <textarea className="form-input" rows="3" placeholder="Describe what you verified at the site..." value={verifyForm.remarks} onChange={e => setVerifyForm({...verifyForm, remarks: e.target.value})} required></textarea>
                            </div>

                            <div style={{ display: 'flex', gap: '12px', marginTop: '16px' }}>
                                <button type="submit" className="btn btn-primary">Confirm Verification</button>
                                <button type="button" className="btn btn-outline" onClick={() => setShowVerifyModal(false)}>Cancel</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
            {/* Image Lightbox Overlay */}
            {lightboxUrl && (
                <div className="modal-overlay" style={{ background: 'rgba(0,0,0,0.95)', zIndex: 9999 }}>
                    <button 
                        onClick={() => setLightboxUrl(null)}
                        style={{ 
                            position: 'absolute', 
                            top: '20px', 
                            right: '20px', 
                            background: '#ff4444', 
                            color: 'white', 
                            border: 'none', 
                            borderRadius: '50%', 
                            width: '50px', 
                            height: '50px', 
                            fontSize: '24px', 
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            boxShadow: '0 4px 12px rgba(255,0,0,0.3)',
                            zIndex: 10000
                        }}
                    >
                        &times;
                    </button>
                    <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px' }}>
                        {lightboxUrl.toLowerCase().endsWith('.pdf') ? (
                            <iframe src={lightboxUrl} style={{ width: '90%', height: '90%', border: 'none', borderRadius: '12px' }} title="Document Viewer"></iframe>
                        ) : (
                            <img src={lightboxUrl} style={{ maxWidth: '95%', maxHeight: '95%', objectFit: 'contain', borderRadius: '12px', boxShadow: '0 20px 50px rgba(0,0,0,0.5)' }} alt="Evidence" />
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
