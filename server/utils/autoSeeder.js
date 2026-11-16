const mongoose = require('mongoose');
const Department = require('../models/Department');
const User = require('../models/User');
const bcrypt = require('bcryptjs');

const wardNames = [
    // Vijayanagar AC (167)
    { no: 156, name: 'Kempapura Agrahara', dept: 'Roads & Infra' },
    { no: 157, name: 'Vijayanagar', dept: 'Water Supply' },
    { no: 158, name: 'Hosahalli', dept: 'Sanitation' },
    { no: 159, name: 'Hampi Nagar', dept: 'Parks' },
    { no: 160, name: 'Bapuji Nagar', dept: 'Public Works' },
    { no: 161, name: 'Attiguppe', dept: 'Electricity' },
    { no: 162, name: 'Gali Anjenaya Temple Ward', dept: 'Roads & Infra' },
    { no: 163, name: 'Veerabhadranagar', dept: 'Water Supply' },
    { no: 164, name: 'Avalahalli', dept: 'Sanitation' },

    // Chickpet AC (169)
    { no: 171, name: 'Sudham Nagara', dept: 'Public Works' },
    { no: 172, name: 'Dharmaraya Swamy Temple Ward', dept: 'Sanitation' },
    { no: 173, name: 'Sunkenahalli', dept: 'Roads & Infra' },
    { no: 174, name: 'Vishveshwara Puram', dept: 'Water Supply' },
    { no: 175, name: 'Ashoka Pillar', dept: 'Public Works' },
    { no: 176, name: 'Someshwara Nagar', dept: 'Electricity' },
    { no: 177, name: 'Hombegowda Nagara', dept: 'Sanitation' },

    // BTM Layout AC (172)
    { no: 185, name: 'Ejipura', dept: 'Roads & Infra' },
    { no: 186, name: 'Koramangala', dept: 'Parks' },
    { no: 187, name: 'Adugodi', dept: 'Sanitation' },
    { no: 188, name: 'Lakkasandra', dept: 'Water Supply' },
    { no: 189, name: 'Suddagunte Palya', dept: 'Electricity' },
    { no: 190, name: 'Madivala', dept: 'Public Works' },
    { no: 191, name: 'Jakkasandra', dept: 'Parks' },
    { no: 192, name: 'BTM Layout', dept: 'Roads & Infra' },
    { no: 193, name: 'N S Palya', dept: 'Water Supply' },

    // Jayanagar AC (173)
    { no: 194, name: 'Gurappanapalya', dept: 'Sanitation' },
    { no: 195, name: 'Tilak Nagar', dept: 'Public Works' },
    { no: 196, name: 'Byrasandra', dept: 'Roads & Infra' },
    { no: 197, name: 'Shakambari Nagar', dept: 'Parks' },
    { no: 198, name: 'J P Nagar', dept: 'Public Works' },
    { no: 199, name: 'Sarakki', dept: 'Water Supply' },

    // Padmanaba Nagar AC (171)
    { no: 200, name: 'Yediyur', dept: 'Roads & Infra' },
    { no: 201, name: 'Umamaheshwari Ward', dept: 'Sanitation' },
    { no: 202, name: 'Ganesh Mandir Ward', dept: 'Parks' },
    { no: 203, name: 'Banashankari Temple Ward', dept: 'Water Supply' },
    { no: 204, name: 'Kumaraswamy Layout', dept: 'Public Works' },
    { no: 205, name: 'Vikram Nagar', dept: 'Electricity' },
    { no: 206, name: 'Padmanabha Nagar', dept: 'Roads & Infra' },
    { no: 207, name: 'Kamakya Nagar', dept: 'Sanitation' },
    { no: 208, name: 'Deen Dayalu Ward', dept: 'Parks' },
    { no: 209, name: 'Hosakerehalli', dept: 'Water Supply' },

    // Basavanagudi AC (170)
    { no: 210, name: 'Basavanagudi', dept: 'Public Works' },
    { no: 211, name: 'Hanumanth Nagar', dept: 'Roads & Infra' },
    { no: 212, name: 'Srinivasa Nagar', dept: 'Sanitation' },
    { no: 213, name: 'Srinagar', dept: 'Parks' },
    { no: 214, name: 'Girinagar', dept: 'Water Supply' },
    { no: 215, name: 'Katriguppe', dept: 'Public Works' },
    { no: 216, name: 'Vidyapeeta Ward', dept: 'Electricity' }
];

const seedWardsIfEmpty = async () => {
    try {
        const userCount = await User.countDocuments();
        if (userCount === 0) {
            console.log('👥 Database has no users. Auto-seeding users...');
            const salt = await bcrypt.genSalt(10);
            const adminPassword = await bcrypt.hash('password123', salt);
            await User.insertMany([
                { name: 'Admin Singh', email: 'admin@urbanhelix.gov', password: adminPassword, role: 'admin', phone: '9876543210', aadhaarNumber: '5421-XXXX-8910', isAadhaarVerified: true, aadhaarVerifiedAt: new Date() },
                { name: 'Rajesh Kumar', email: 'rajesh.engineer@urbanhelix.gov', password: adminPassword, role: 'engineer', phone: '9876543211', aadhaarNumber: '6712-XXXX-4532', isAadhaarVerified: true, aadhaarVerifiedAt: new Date() },
                { name: 'Vikram Mehta', email: 'vikram@contractor.com', password: adminPassword, role: 'contractor', phone: '9876543212', aadhaarNumber: '9012-XXXX-7841', isAadhaarVerified: true, aadhaarVerifiedAt: new Date() },
                { name: 'Sunita Sharma', email: 'sunita.finance@urbanhelix.gov', password: adminPassword, role: 'financial_officer', phone: '9876543213', aadhaarNumber: '4390-XXXX-2109', isAadhaarVerified: true, aadhaarVerifiedAt: new Date() },
                { name: 'Ananya Das', email: 'ananya@citizen.com', password: adminPassword, role: 'citizen', phone: '9876543214', aadhaarNumber: null, isAadhaarVerified: false }
            ]);
            console.log('✅ Users Seeded Successfully (Officers Aadhaar-Verified, Citizen Standard Access)');
        }

        const count = await Department.countDocuments();
        if (count === 0) {
            console.log('📦 Database is empty. Auto-seeding South Zone Wards...');
            const wards = wardNames.map(w => {
                const total = Math.floor(Math.random() * 20000000) + 10000000;
                const allocated = Math.floor(total * 0.8);
                const spent = Math.floor(allocated * (Math.random() * 0.5 + 0.4));
                
                return {
                    name: `${w.dept} - ${w.name}`,
                    ward: w.name,
                    wardNo: w.no,
                    totalBudget: total,
                    allocatedBudget: allocated,
                    spentBudget: spent,
                    fiscalYear: '2025-2026'
                };
            });
            await Department.insertMany(wards);
            console.log(`✅ ${wards.length} South Zone Wards Seeded Successfully`);
        } else {
            console.log(`📦 Database already contains ${count} wards. Skipping auto-seed.`);
        }
    } catch (err) {
        console.error('❌ Auto-seeding failed:', err);
    }
};

module.exports = seedWardsIfEmpty;
