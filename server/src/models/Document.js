import mongoose from 'mongoose';

const documentSchema = new mongoose.Schema(
  {
    leadId: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', index: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    category: {
      type: String,
      enum: ['Company KYC', 'Promoter KYC', 'DPR', 'Financial Model', 'Other Document'],
      required: true,
    },
    fileId: { type: mongoose.Schema.Types.ObjectId, index: true, default: null },
    filename: { type: String, trim: true, default: '' },
    originalName: { type: String, required: true, trim: true },
    storageName: { type: String, trim: true, default: '' },
    storageProvider: { type: String, enum: ['gridfs', 'local'], default: 'gridfs' },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
  },
  { timestamps: true }
);

documentSchema.index({ createdAt: -1 });

const Document = mongoose.models.Document || mongoose.model('Document', documentSchema);
export default Document;
