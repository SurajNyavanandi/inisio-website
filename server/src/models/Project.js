import mongoose from 'mongoose';

const projectSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: false,
    },
    clientProjectId: {
      type: String,
      default: '',
      trim: true,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
    },
    mobile: {
      type: String,
      trim: true,
    },
    promoterName: {
      type: String,
      required: [true, 'Promoter name is required'],
      trim: true,
    },
    projectName: {
      type: String,
      required: [true, 'Project title is required'],
      trim: true,
    },
    industry: {
      type: String,
      required: [true, 'Industry category is required'],
    },
    projectType: {
      type: String,
      default: '',
      trim: true,
    },
    projectNature: {
      type: String,
      enum: ['Greenfield', 'Expansion'],
      default: 'Greenfield',
    },
    currentProjectStage: {
      type: String,
      default: 'Project Planning',
      trim: true,
    },
    location: {
      type: String,
      default: 'India',
    },
    capexCr: {
      type: Number,
      required: true,
    },
    loanCr: {
      type: Number,
      required: true,
    },
    equityCr: {
      type: Number,
      default: 0,
    },
    dscr: {
      type: Number,
      default: 0,
    },
    feasibilityScore: {
      type: Number,
      default: 0,
    },
    bankabilityRating: {
      type: String,
      default: '',
    },
    subsidyEligible: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      enum: ['Draft', 'Pending Audit', 'CA Approved', 'Bank Submitted', 'Sanctioned', 'Clarification Needed'],
      default: 'Pending Audit',
    },
    caReviewNotes: {
      type: String,
      default: '',
    },
    assignedCA: {
      type: String,
      default: '',
    },
    dprAssignedTo: {
      type: String,
      default: '',
    },
    consultationAssignedTo: {
      type: String,
      default: '',
    },
    uploadedDocuments: {
      type: Array,
      default: [],
    },
    dprFile: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    cmaFile: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    documentsUploaded: {
      type: Boolean,
      default: false,
    },
    assignedBank: {
      type: String,
      default: '',
    },
    sanctionDate: {
      type: Date,
    },
    promotersList: {
      type: Array,
      default: [],
    },
    costComponents: {
      type: Array,
      default: [],
    },
    meansOfFinance: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    checklistUploaded: {
      type: Boolean,
      default: false,
    },
    checklistFileName: {
      type: String,
      default: '',
    },
    documents: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    isFunded: {
      type: Boolean,
      default: false,
    },
    executionJourney: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Indexes for filters, sorts, and lookups
projectSchema.index({ clientProjectId: 1 }, { sparse: true });
projectSchema.index({ userId: 1, createdAt: -1 });
projectSchema.index({ email: 1, createdAt: -1 });
projectSchema.index({ mobile: 1 });
projectSchema.index({ status: 1 });
projectSchema.index({ industry: 1 });
projectSchema.index({ assignedCA: 1 });
projectSchema.index({ createdAt: -1 });
projectSchema.index({ updatedAt: -1 });

const Project = mongoose.models.Project || mongoose.model('Project', projectSchema);
export default Project;
