const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true, minlength: 6 },
    role: {
        type: String,
        enum: ['citizen', 'engineer', 'contractor', 'financial_officer', 'admin', 'auditor'],
        default: 'citizen',
    },
    walletAddress: { type: String, default: null },
    department: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', default: null },
    phone: { type: String, default: null },
    isActive: { type: Boolean, default: true },
    pushTokens: [{ type: String }],
    bankDetails: {
        accountNumber: { type: String, default: null },
        ifscCode: { type: String, default: null },
        bankName: { type: String, default: null }
    },
    aadhaarNumber: { type: String, default: null },
    isAadhaarVerified: { type: Boolean, default: false },
    aadhaarVerifiedAt: { type: Date, default: null },
}, { timestamps: true });

// Hash password before saving
userSchema.pre('save', async function (next) {
    if (!this.isModified('password')) return next();
    const salt = await bcrypt.genSalt(12);
    this.password = await bcrypt.hash(this.password, salt);
    next();
});

// Compare password
userSchema.methods.comparePassword = async function (candidatePassword) {
    return bcrypt.compare(candidatePassword, this.password);
};

// Remove password from JSON output
userSchema.methods.toJSON = function () {
    const obj = this.toObject();
    delete obj.password;
    return obj;
};

module.exports = mongoose.model('User', userSchema);
