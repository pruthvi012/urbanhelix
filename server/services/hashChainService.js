const crypto = require('crypto');
const HashChainRecord = require('../models/HashChainRecord');

class HashChainService {
    /**
     * Compute SHA-256 hash of a string
     */
    static computeHash(data) {
        return crypto.createHash('sha256').update(data).digest('hex');
    }

    /**
     * Add a new record to the hash chain
     */
    static async addRecord(recordType, data, relatedEntity = null, createdBy = null, blockchainId = null, transactionHash = null) {
        // Get the last record in the chain
        const lastRecord = await HashChainRecord.findOne().sort({ sequenceNumber: -1 });

        const sequenceNumber = lastRecord ? lastRecord.sequenceNumber + 1 : 1;
        const previousHash = lastRecord ? lastRecord.recordHash : '0'.repeat(64); // Genesis block

        // Compute data hash
        const dataString = JSON.stringify(data);
        const dataHash = this.computeHash(dataString);

        // Compute record hash: SHA-256(dataHash + previousHash + sequenceNumber)
        const recordHash = this.computeHash(`${dataHash}${previousHash}${sequenceNumber}`);

        const record = await HashChainRecord.create({
            sequenceNumber,
            recordType,
            data,
            dataHash,
            previousHash,
            recordHash,
            relatedEntity,
            createdBy,
            blockchainId,
            transactionHash
        });

        return record;
    }

    /**
     * Verify the integrity of a single record
     */
    static async verifyRecord(recordId) {
        const record = await HashChainRecord.findById(recordId);
        if (!record) return { valid: false, error: 'Record not found' };

        // Recompute data hash
        const dataString = JSON.stringify(record.data);
        const expectedDataHash = this.computeHash(dataString);

        if (expectedDataHash !== record.dataHash) {
            return { valid: false, error: 'Data hash mismatch — data has been tampered with' };
        }

        // Recompute record hash
        const expectedRecordHash = this.computeHash(
            `${record.dataHash}${record.previousHash}${record.sequenceNumber}`
        );

        if (expectedRecordHash !== record.recordHash) {
            return { valid: false, error: 'Record hash mismatch — record has been tampered with' };
        }

        // Verify chain linkage (check previous record)
        if (record.sequenceNumber > 1) {
            const prevRecord = await HashChainRecord.findOne({ sequenceNumber: record.sequenceNumber - 1 });
            if (!prevRecord) {
                return { valid: false, error: 'Previous record missing — chain broken' };
            }
            if (prevRecord.recordHash !== record.previousHash) {
                return { valid: false, error: 'Previous hash mismatch — chain tampered' };
            }
        } else {
            // Genesis record
            if (record.previousHash !== '0'.repeat(64)) {
                return { valid: false, error: 'Genesis record has invalid previous hash' };
            }
        }

        return { valid: true, record };
    }

    /**
     * Verify the entire hash chain integrity
     */
    static async verifyChain() {
        const records = await HashChainRecord.find().sort({ sequenceNumber: 1 });

        if (records.length === 0) {
            return { valid: true, message: 'Chain is empty', totalRecords: 0 };
        }

        const errors = [];

        for (let i = 0; i < records.length; i++) {
            const record = records[i];

            // Verify data hash
            const dataString = JSON.stringify(record.data);
            const expectedDataHash = this.computeHash(dataString);
            if (expectedDataHash !== record.dataHash) {
                errors.push({ 
                    sequenceNumber: record.sequenceNumber, 
                    error: 'Data hash mismatch',
                    details: { expected: expectedDataHash, stored: record.dataHash }
                });
                continue;
            }

            // Verify record hash
            const expectedRecordHash = this.computeHash(
                `${record.dataHash}${record.previousHash}${record.sequenceNumber}`
            );
            if (expectedRecordHash !== record.recordHash) {
                errors.push({ 
                    sequenceNumber: record.sequenceNumber, 
                    error: 'Record hash mismatch',
                    details: { expected: expectedRecordHash, stored: record.recordHash }
                });
                continue;
            }

            // Verify chain linkage
            if (i === 0) {
                if (record.previousHash !== '0'.repeat(64)) {
                    errors.push({ sequenceNumber: record.sequenceNumber, error: 'Invalid genesis hash' });
                }
            } else {
                if (records[i - 1].recordHash !== record.previousHash) {
                    errors.push({ 
                        sequenceNumber: record.sequenceNumber, 
                        error: 'Chain link broken',
                        details: { expected: records[i - 1].recordHash, stored: record.previousHash }
                    });
                }
            }
        }

        // Verify live project records against ledger blocks
        try {
            const Project = require('../models/Project');
            const projects = await Project.find({
                $or: [
                    { hashChainRecordId: { $ne: null } },
                    { paymentBlocked: true },
                    { 'finalBills.suspicious': true },
                    { 'expenditures.0': { $exists: true } }
                ]
            });
            for (const p of projects) {
                const projCheck = await this.verifyProjectIntegrity(p._id);
                if (!projCheck.valid && projCheck.discrepancies?.length > 0) {
                    for (const disc of projCheck.discrepancies) {
                        errors.push({
                            sequenceNumber: disc.recordSeq || projCheck.sequenceNumber || 0,
                            error: disc.error || `Project "${p.title}" database tampering detected (${disc.field || 'budget'})`,
                            details: { expected: disc.ledger, stored: disc.current, projectId: p._id }
                        });
                    }
                }
            }
        } catch (projErr) {
            console.error('Project state audit error during verifyChain:', projErr);
        }

        return {
            valid: errors.length === 0,
            totalRecords: records.length,
            errors,
        };
    }

    /**
     * Get recent chain records with pagination
     */
    static async getRecentRecords(page = 1, limit = 20) {
        const records = await HashChainRecord.find()
            .sort({ sequenceNumber: -1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .populate('createdBy', 'name email role');

        const total = await HashChainRecord.countDocuments();

        return { records, total, page, totalPages: Math.ceil(total / limit) };
    }

    /**
     * Verify the integrity of a project's current state against its linked hash record
     */
    static async verifyProjectIntegrity(projectId) {
        const Project = require('../models/Project');
        const project = await Project.findById(projectId);
        if (!project) return { valid: false, error: 'Project not found' };

        // Query all hash records for this project
        const records = await HashChainRecord.find({
            $or: [
                { 'relatedEntity.entityId': project._id },
                { 'data.project': project._id },
                { 'data.projectId': project._id },
                { _id: project.hashChainRecordId }
            ]
        }).sort({ sequenceNumber: 1 });

        const discrepancies = [];

        // 1. Check data integrity of linked records themselves
        for (const record of records) {
            const recordDataString = JSON.stringify(record.data);
            const expectedDataHash = this.computeHash(recordDataString);
            if (expectedDataHash !== record.dataHash) {
                discrepancies.push({
                    field: 'hash_chain_ledger',
                    error: `Ledger block #${record.sequenceNumber} data hash mismatch!`
                });
            }
        }

        // 2. Proposal / Creation Stage Check
        const creationRecord = records.find(r => r.recordType === 'project_created');
        if (creationRecord) {
            const initialBudget = creationRecord.data.budget || creationRecord.data.estimatedBudget;
            if (initialBudget && Number(project.estimatedBudget) !== Number(initialBudget)) {
                discrepancies.push({
                    field: 'estimatedBudget',
                    ledger: initialBudget,
                    current: project.estimatedBudget,
                    stage: 'proposal'
                });
            }
        }

        // 3. Approval Stage Check (if approved or budget allocated)
        const approvalRecord = records.find(r => r.recordType === 'project_approved');
        if (approvalRecord) {
            const approvedBudget = approvalRecord.data.allocatedBudget;
            if (approvedBudget && project.allocatedBudget && Number(project.allocatedBudget) !== Number(approvedBudget)) {
                discrepancies.push({
                    field: 'allocatedBudget',
                    ledger: approvedBudget,
                    current: project.allocatedBudget,
                    stage: 'approval'
                });
            }
        }

        // 4. Fallback check for single linked record if creation/approval records not separately identified
        if (project.hashChainRecordId && !creationRecord && !approvalRecord) {
            const record = await HashChainRecord.findById(project.hashChainRecordId);
            if (record) {
                const ledgerBudget = record.data.allocatedBudget || record.data.budget || record.data.estimatedBudget;
                const currentBudget = project.allocatedBudget > 0 ? project.allocatedBudget : project.estimatedBudget;
                if (ledgerBudget && currentBudget && Number(ledgerBudget) !== Number(currentBudget)) {
                    discrepancies.push({
                        field: 'budget',
                        ledger: ledgerBudget,
                        current: currentBudget
                    });
                }
            }
        }
        const mainRecord = approvalRecord || creationRecord || records[0];

        // 5. Final Bill / Release Tampering Check
        const suspiciousBill = (project.finalBills || []).find(b => b.suspicious);
        if (project.paymentBlocked || suspiciousBill) {
            const finalBillRec = [...records].reverse().find(r => r.recordType && r.recordType.startsWith('final_bill'));
            discrepancies.push({
                field: 'final_bill_release',
                error: suspiciousBill?.tamperReason || `Project "${project.title}" fund release blocked due to tampering.`,
                ledger: project.allocatedBudget || project.estimatedBudget,
                current: suspiciousBill?.claimedAmount || project.allocatedBudget,
                stage: 'final_bill',
                recordSeq: finalBillRec?.sequenceNumber || mainRecord?.sequenceNumber || 0
            });
        }

        // 6. Expenditure Entry Hash Integrity Check
        if (project.expenditures && project.expenditures.length > 0) {
            for (const exp of project.expenditures) {
                const str = `${exp.amount}|${new Date(exp.date).toISOString()}|${exp.invoiceUrl}|${exp.vendor}|${exp.progressPhotoUrl || ''}`;
                const expectedExpHash = this.computeHash(str);
                if (expectedExpHash !== exp.entryHash) {
                    const expRec = [...records].reverse().find(r => r.recordType === 'expenditure_logged' && String(r.data?.entryHash) === String(exp.entryHash));
                    discrepancies.push({
                        field: 'expenditure',
                        error: `Project "${project.title}" expenditure entry hash mismatch (${exp.vendor})`,
                        stage: 'expenditure',
                        recordSeq: expRec?.sequenceNumber || mainRecord?.sequenceNumber || 0
                    });
                }
            }
        }

        return {
            valid: discrepancies.length === 0,
            discrepancies,
            sequenceNumber: mainRecord?.sequenceNumber || 0,
            project: {
                title: project.title,
                projectCode: project.projectCode
            }
        };
    }
}

module.exports = HashChainService;
