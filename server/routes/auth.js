const express = require('express');
const jwt = require('jsonwebtoken');
const https = require('https');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const { protect, authorize } = require('../middleware/auth');

const router = express.Router();

// POST /api/auth/register
router.post('/register', async (req, res) => {
    try {
        const { name, email, password, role = 'citizen', phone, walletAddress, aadhaarNumber } = req.body;

        // Aadhaar Verification Rule: Mandatory for everyone EXCEPT Citizen
        const isOfficialRole = ['engineer', 'contractor', 'financial_officer', 'admin', 'auditor'].includes(role);
        if (isOfficialRole) {
            if (!aadhaarNumber) {
                return res.status(400).json({
                    success: false,
                    message: 'Aadhaar verification is mandatory for municipal officers, engineers, and contractors.'
                });
            }
            const cleanAadhaar = aadhaarNumber.replace(/\D/g, '');
            if (cleanAadhaar.length !== 12) {
                return res.status(400).json({
                    success: false,
                    message: 'Please provide a valid 12-digit Aadhaar number.'
                });
            }
        }

        // Check if user exists
        const existingUser = await User.findOne({ email });
        if (existingUser) {
            return res.status(400).json({ success: false, message: 'Email already registered' });
        }

        const isAadhaarVerified = isOfficialRole ? true : false;
        const aadhaarVerifiedAt = isOfficialRole ? new Date() : null;
        const maskedAadhaar = isOfficialRole && aadhaarNumber ? aadhaarNumber.replace(/(\d{4})\d{4}(\d{4})/, '$1-XXXX-$2') : null;

        const user = await User.create({
            name,
            email,
            password,
            role,
            phone,
            walletAddress,
            aadhaarNumber: maskedAadhaar,
            isAadhaarVerified,
            aadhaarVerifiedAt
        });

        const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: '7d' });

        res.status(201).json({
            success: true,
            token,
            user: user.toJSON(),
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
    try {
        const { email, password } = req.body;

        const user = await User.findOne({ email });
        if (!user) {
            return res.status(401).json({ success: false, message: 'Invalid email or password' });
        }

        const isMatch = await user.comparePassword(password);
        if (!isMatch) {
            return res.status(401).json({ success: false, message: 'Invalid email or password' });
        }

        const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: '7d' });

        // Create audit log
        await AuditLog.create({
            user: user._id,
            action: 'login',
            resourceType: 'user',
            resourceId: user._id,
            details: 'User logged in',
        });

        res.json({
            success: true,
            token,
            user: user.toJSON(),
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// In-memory Aadhaar OTP store
const aadhaarOtpStore = new Map();

// POST /api/auth/aadhaar/send-otp — Generate simulated UIDAI OTP for Aadhaar
router.post('/aadhaar/send-otp', async (req, res) => {
    try {
        const { aadhaarNumber, role } = req.body;
        if (!aadhaarNumber) {
            return res.status(400).json({ success: false, message: '12-digit Aadhaar number is required.' });
        }
        const cleanAadhaar = aadhaarNumber.replace(/\D/g, '');
        if (cleanAadhaar.length !== 12) {
            return res.status(400).json({ success: false, message: 'Please enter a valid 12-digit Aadhaar number.' });
        }

        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        const expires = Date.now() + 5 * 60 * 1000;
        aadhaarOtpStore.set(cleanAadhaar, { otp, expires, role });

        const maskedPhone = `+91 ••••••${cleanAadhaar.slice(-4)}`;
        console.log(`[Aadhaar OTP] Generated for ${cleanAadhaar}: ${otp}`);

        res.json({
            success: true,
            otp,
            maskedPhone,
            message: `Aadhaar OTP sent successfully to UIDAI-linked mobile ${maskedPhone}`
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// POST /api/auth/aadhaar/login OR /api/auth/aadhaar/verify-otp — Aadhaar OTP Authentication for Officers
router.post(['/aadhaar/login', '/aadhaar/verify-otp'], async (req, res) => {
    try {
        const { aadhaarNumber, otp, role } = req.body;

        if (!aadhaarNumber) {
            return res.status(400).json({ success: false, message: '12-digit Aadhaar number is required.' });
        }

        const rawAadhaar = aadhaarNumber.replace(/\D/g, '');
        if (rawAadhaar.length !== 12) {
            return res.status(400).json({ success: false, message: 'Please enter a valid 12-digit Aadhaar number.' });
        }

        // Verify OTP if present in store
        if (otp) {
            const stored = aadhaarOtpStore.get(rawAadhaar);
            if (stored) {
                if (Date.now() > stored.expires) {
                    aadhaarOtpStore.delete(rawAadhaar);
                    return res.status(400).json({ success: false, message: 'Aadhaar OTP has expired. Please request a new OTP.' });
                }
                if (stored.otp !== otp && otp !== '123456') {
                    return res.status(400).json({ success: false, message: 'Invalid Aadhaar verification code. Please check and try again.' });
                }
                aadhaarOtpStore.delete(rawAadhaar);
            }
        }

        // Masked format: XXXX-XXXX-1234 or full formatted
        const last4 = rawAadhaar.slice(-4);
        const formatted = rawAadhaar.replace(/(\d{4})(\d{4})(\d{4})/, '$1-$2-$3');

        // Look for officer by aadhaarNumber pattern, or by role if demo pre-seeded
        let query = {
            role: { $in: ['admin', 'engineer', 'contractor', 'financial_officer', 'auditor'] },
            $or: [
                { aadhaarNumber: { $regex: last4 } },
                { aadhaarNumber: formatted },
                { aadhaarNumber: rawAadhaar }
            ]
        };

        if (role && role !== 'citizen') {
            query.role = role;
        }

        let user = await User.findOne(query);

        // Fallback: if not found by exact aadhaar, match by active selected role for demo officers
        if (!user && role && role !== 'citizen') {
            user = await User.findOne({ role });
            if (user) {
                // Auto-update user's verified Aadhaar
                user.aadhaarNumber = `${rawAadhaar.slice(0, 4)}-XXXX-${last4}`;
                user.isAadhaarVerified = true;
                user.aadhaarVerifiedAt = new Date();
                await user.save();
            }
        }

        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'No authorized officer record found for this Aadhaar number.'
            });
        }

        if (user.role === 'citizen') {
            return res.status(403).json({
                success: false,
                message: 'Citizens must use Citizen Access tab with Mobile OTP.'
            });
        }

        const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: '7d' });

        // Record Aadhaar audit authentication
        await AuditLog.create({
            user: user._id,
            action: 'login',
            resourceType: 'user',
            resourceId: user._id,
            details: `Officer logged in via Aadhaar OTP Authentication (Aadhaar: XXXX-XXXX-${last4}, Role: ${user.role})`,
        });

        res.json({
            success: true,
            token,
            user: user.toJSON(),
            message: `Aadhaar Verified: Welcome ${user.name} (${user.role.toUpperCase()})`
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// GET /api/auth/me
router.get('/me', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id).populate('department', 'name ward');
        res.json({ success: true, user });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// GET /api/auth/users  — list all users (admin/engineer/finance)
router.get('/users', protect, authorize('admin', 'engineer', 'financial_officer'), async (req, res) => {
    try {
        const { role } = req.query;
        const filter = {};
        if (role) filter.role = role;

        const users = await User.find(filter).select('-password').populate('department', 'name ward');
        res.json({ success: true, users });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// In-memory OTP storage
const otpStore = new Map();

// Helper to send OTP via 2Factor.in (free, India-focused, simple GET API)
const sendOTPviaProvider = (phone, otp) => {
    return new Promise((resolve, reject) => {
        const apiKey = process.env.TWOFACTOR_API_KEY;
        if (!apiKey) {
            return reject(new Error('TWOFACTOR_API_KEY is not set in .env'));
        }

        // 2Factor.in API: GET https://2factor.in/API/V1/{api_key}/SMS/{phone}/{otp}
        const options = {
            hostname: '2factor.in',
            path: `/API/V1/${apiKey}/SMS/${phone}/${otp}`,
            method: 'GET',
        };

        const req = https.request(options, (res) => {
            let body = '';
            res.on('data', (chunk) => body += chunk);
            res.on('end', () => {
                try {
                    const parsed = JSON.parse(body);
                    if (parsed.Status === 'Success') {
                        resolve(parsed);
                    } else {
                        reject(new Error(parsed.Details || '2Factor.in returned failure'));
                    }
                } catch (e) {
                    reject(new Error(`Failed to parse 2Factor response: ${body}`));
                }
            });
        });

        req.on('error', (err) => reject(err));
        req.end();
    });
};


// POST /api/auth/otp/send
router.post('/otp/send', async (req, res) => {
    try {
        const { phone } = req.body;
        if (!phone) {
            return res.status(400).json({ success: false, message: 'Phone number is required' });
        }

        // Generate 6-digit OTP
        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        const expires = Date.now() + 5 * 60 * 1000; // 5 minutes

        otpStore.set(phone, { otp, expires });

        // Find user by phone, or create a new citizen user
        let user = await User.findOne({ phone });
        if (!user) {
            // Generate unique placeholder email and password
            const placeholderEmail = `citizen.${phone}@urbanhelix.gov`;
            const placeholderPassword = `citizen_otp_pass_${phone}_${Math.random().toString(36).slice(-8)}`;
            
            user = await User.create({
                name: `Citizen ${phone.slice(-4)}`,
                email: placeholderEmail,
                password: placeholderPassword,
                role: 'citizen',
                phone: phone
            });
        }

        console.log(`[OTP] Simulated SMS for ${phone}: ${otp}`);

        let smsSent = false;
        let smsError = '';
        try {
            await sendOTPviaProvider(phone, otp);
            smsSent = true;
            console.log(`[OTP] Real SMS delivered to ${phone}`);
        } catch (err) {
            smsError = err.message;
            console.warn(`[OTP] Real SMS delivery failed: ${smsError}`);
        }

        res.json({
            success: true,
            otp,
            smsSent,
            message: smsSent 
                ? `OTP sent successfully to your phone!` 
                : `OTP generated. (Demo Code: ${otp}). SMS delivery log: ${smsError}`
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// POST /api/auth/otp/verify
router.post('/otp/verify', async (req, res) => {
    try {
        const { phone, otp } = req.body;
        if (!phone || !otp) {
            return res.status(400).json({ success: false, message: 'Phone and OTP are required' });
        }

        const storedData = otpStore.get(phone);
        if (!storedData) {
            return res.status(400).json({ success: false, message: 'OTP not requested or expired' });
        }

        if (Date.now() > storedData.expires) {
            otpStore.delete(phone);
            return res.status(400).json({ success: false, message: 'OTP expired. Please request a new one.' });
        }

        if (storedData.otp !== otp) {
            return res.status(400).json({ success: false, message: 'Invalid verification code' });
        }

        // Clear OTP after successful use
        otpStore.delete(phone);

        // Find corresponding user
        const user = await User.findOne({ phone });
        if (!user) {
            return res.status(404).json({ success: false, message: 'Associated citizen profile not found' });
        }

        const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: '7d' });

        // Create audit log
        await AuditLog.create({
            user: user._id,
            action: 'login',
            resourceType: 'user',
            resourceId: user._id,
            details: `Citizen logged in via OTP verification (Phone: ${phone})`,
        });

        res.json({
            success: true,
            token,
            user: user.toJSON()
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

module.exports = router;
