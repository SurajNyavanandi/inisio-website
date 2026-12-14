import mongoose from 'mongoose';

const auditLogSchema = new mongoose.Schema(
  {
    action: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    targetType: {
      type: String,
      required: true,
      enum: ['CaProfile', 'User', 'Payment', 'Lead', 'Other'],
      index: true,
    },
    targetId: {
      type: String,
      required: true,
      index: true,
    },
    targetEmail: {
      type: String,
      default: '',
      trim: true,
      lowercase: true,
      index: true,
    },
    actorId: {
      type: String,
      default: '',
    },
    actorEmail: {
      type: String,
      default: '',
      trim: true,
      lowercase: true,
    },
    actorRole: {
      type: String,
      default: '',
      trim: true,
    },
    before: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    after: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    diff: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    timestamp: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    timestamps: false,
  }
);

const AuditLog = mongoose.models.AuditLog || mongoose.model('AuditLog', auditLogSchema);
export default AuditLog;
