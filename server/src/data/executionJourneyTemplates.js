/**
 * Configurable Industry-Specific Project Execution Journey Templates
 * Defines 7-stage milestone frameworks tailored by Industry, Project Type, Nature (Greenfield/Expansion), and Scale.
 */

export const EXECUTION_STAGES = [
  'Stage 1 — Project Planning',
  'Stage 2 — Land & Infrastructure',
  'Stage 3 — Project Preparation',
  'Stage 4 — Approvals & Licensing',
  'Stage 5 — Funding',
  'Stage 6 — Implementation',
  'Stage 7 — Project Commencement',
];

export const MILESTONE_STATUSES = [
  'Not Started',
  'In Progress',
  'Completed',
  'Delayed',
  'Blocked',
  'Not Applicable',
];

const m = (
  key,
  stepNumber,
  stageIndex,
  title,
  description,
  {
    durationDays = 14,
    weight = 1,
    optional = false,
    dependencies = [],
    responsible = 'Promoter',
    checklist = [],
  } = {}
) => ({
  milestoneKey: key,
  stepNumber,
  stage: EXECUTION_STAGES[stageIndex] || EXECUTION_STAGES[0],
  title,
  description,
  suggestedDurationDays: durationDays,
  weight,
  isOptional: optional,
  dependencies,
  defaultResponsiblePerson: responsible,
  defaultDocumentChecklist: checklist,
});

export const INDUSTRY_JOURNEY_TEMPLATES = [
  {
    templateId: 'lpg_bottling_gas_v1',
    version: '1.0.0',
    industry: 'Renewable Energy & CBG / Bio-Gas',
    industryAliases: [
      'lpg',
      'lpg bottling',
      'gas distribution',
      'cng',
      'bio-gas',
      'cbg',
      'oil & gas',
      'fuel',
    ],
    projectTypes: [
      'LPG Bottling / Gas Distribution Plant',
      'CBG / Bio-CNG Plant',
      'City Gas & Industrial Fuel Depot',
    ],
    applicableNatures: ['Greenfield', 'Expansion'],
    scaleNotes: 'Requires PESO / Petroleum & Explosives Safety compliance and Fire NOC prior to commissioning.',
    description:
      'End-to-end execution journey for LPG bottling, CBG, and gas distribution projects covering statutory PESO licensing, storage civil works, safety interlocks, and commercial launch.',
    milestones: [
      m('mkt_demand', 1, 0, 'Market Assessment & Demand Study', 'Assess regional domestic, commercial, and industrial cylinder/gas off-take demand.', {
        durationDays: 14,
        responsible: 'Promoter / Market Advisor',
        checklist: ['Catchment Demand Note', 'Off-take / Distributor Letters of Intent'],
      }),
      m('land_site', 2, 1, 'Land Identification & Site Suitability', 'Verify zoning, access road width, safety setback distances, and secure sale deed or lease.', {
        durationDays: 25,
        dependencies: ['mkt_demand'],
        checklist: ['Land Title / Lease Agreement', 'Site Zoning & Safety Distance Plan'],
      }),
      m('feasibility_dpr', 3, 2, 'Project Feasibility & DPR', 'Complete Inisio bankability evaluation, detailed project report, and capex quotes.', {
        durationDays: 21,
        dependencies: ['land_site'],
        responsible: 'DPR Consultant / CA',
        checklist: ['Detailed Project Report (DPR)', 'CMA Financial Projections', 'Vendor Equipment Quotations'],
      }),
      m('statutory_approvals', 4, 3, 'Statutory Approvals & Licensing', 'Obtain PESO layout approval, State Pollution Board CTE, local Fire NOC, and Weight & Measures permissions.', {
        durationDays: 45,
        dependencies: ['land_site'],
        responsible: 'Licensing / Technical Consultant',
        checklist: ['PESO Layout Approval', 'PCB Consent to Establish (CTE)', 'Provisional Fire NOC'],
      }),
      m('loan_application', 5, 4, 'Bank Loan Application', 'Submit promoter KYC, DPR, CMA data, and collateral file to target PSU/private banks.', {
        durationDays: 14,
        dependencies: ['feasibility_dpr'],
        responsible: 'CA / Debt Syndication Advisor',
        checklist: ['Bank Loan Application Form', 'Promoter & Entity KYC', 'Inisio AI Teaser / CMA File'],
      }),
      m('loan_sanction', 6, 4, 'Loan Sanction & Documentation', 'Complete lender appraisal, legal/valuation reports, sanction acceptance, and security creation.', {
        durationDays: 30,
        dependencies: ['loan_application'],
        responsible: 'Promoter / Banking Liaison',
        checklist: ['Sanction Letter', 'Executed Loan Agreement', 'Mortgage / ROC Charge Filings'],
      }),
      m('civil_storage', 7, 5, 'Civil Works & Storage Infrastructure', 'Construct boundary wall, cylinder filling shed, bullet/tank foundations, and fire water reservoir.', {
        durationDays: 60,
        dependencies: ['statutory_approvals', 'loan_sanction'],
        responsible: 'Civil Contractor / Project Engineer',
        checklist: ['Approved Structural Drawings', 'Tank Foundation Certification'],
      }),
      m('machinery_procurement', 8, 5, 'Plant & Machinery Procurement', 'Procure filling carousels, compressors, cryogenic/storage bullets, vaporizers, and piping.', {
        durationDays: 45,
        dependencies: ['loan_sanction'],
        checklist: ['Purchase Orders', 'Manufacturer Test Certificates'],
      }),
      m('installation_safety', 9, 5, 'Installation & Safety Systems', 'Erect gas pipelines, leak detection sensors, earthing, ESD interlocks, and fire hydrant network.', {
        durationDays: 30,
        dependencies: ['civil_storage', 'machinery_procurement'],
        responsible: 'Safety & Mechanical Engineer',
        checklist: ['Hydro-testing & NDT Report', 'Gas Leak & Fire Safety Layout'],
      }),
      m('final_inspection', 10, 6, 'Inspection & Required Approvals', 'Complete final PESO licensing inspection, Factory Inspector sign-off, and PCB CTO.', {
        durationDays: 21,
        dependencies: ['installation_safety', 'statutory_approvals'],
        responsible: 'Safety Officer / Consultant',
        checklist: ['PESO Final Storage & Bottling License', 'PCB Consent to Operate (CTO)'],
      }),
      m('trial_ops', 11, 6, 'Trial Operations', 'Execute nitrogen purging, pressure testing, mock emergency drill, and pilot cylinder filling.', {
        durationDays: 10,
        dependencies: ['final_inspection'],
        responsible: 'Plant Operations Lead',
        checklist: ['Commissioning & Purge Log', 'Trial Run Safety Sign-Off'],
      }),
      m('commercial_commenced', 12, 6, 'Commercial Operations Commenced', 'Begin commercial bottling/distribution dispatch and update lender COD certificate.', {
        durationDays: 7,
        dependencies: ['trial_ops'],
        responsible: 'Promoter',
        checklist: ['COD Certificate (CA/Engineer)', 'First Commercial Dispatch Invoice'],
      }),
    ],
  },
  {
    templateId: 'food_processing_dairy_v1',
    version: '1.0.0',
    industry: 'Food Processing & Cold Chain',
    industryAliases: ['food', 'dairy', 'cold chain', 'agro', 'beverage', 'rice mill', 'food processing'],
    projectTypes: [
      'Dairy Processing Unit',
      'Food Processing & Packaging Plant',
      'Cold Chain & Controlled Atmosphere Storage',
    ],
    applicableNatures: ['Greenfield', 'Expansion'],
    scaleNotes: 'Eligible for PMKSY / MoFPI & state food processing subsidies where applicable.',
    description:
      'Structured food processing and dairy project journey covering raw milk/agro sourcing study, FSSAI/PCB approvals, hygienic civil/cold room buildout, and trial runs.',
    milestones: [
      m('mkt_product', 1, 0, 'Market Research & Product Selection', 'Map raw milk/agro procurement belt, SKU mix (pasteurized milk, curd, ghee, frozen food), and buyers.', {
        durationDays: 14,
        responsible: 'Promoter / Market Advisor',
        checklist: ['Raw Material Catchment Study', 'Distributor / B2B Buyer Tie-ups'],
      }),
      m('land_site_dev', 2, 1, 'Land & Site Development', 'Finalize industrial/food park plot, water borewell/ETP space, and boundary grading.', {
        durationDays: 25,
        dependencies: ['mkt_product'],
        checklist: ['Land Ownership / MIDC/Industrial Lease', 'Site Layout Plan'],
      }),
      m('feasibility_dpr', 3, 2, 'Project Feasibility & DPR', 'Prepare technical DPR, PMKSY/subsidy mapping, machinery quotes, and promoter contribution plan.', {
        durationDays: 21,
        dependencies: ['land_site_dev'],
        responsible: 'DPR Consultant / CA',
        checklist: ['Food Processing DPR & CMA', 'Chilling / Processing Line Quotes'],
      }),
      m('food_approvals', 4, 3, 'Food Safety / Industry Approvals', 'Secure FSSAI registration/central license application, PCB CTE (with ETP), and Factory plan approval.', {
        durationDays: 35,
        dependencies: ['land_site_dev'],
        responsible: 'Food Regulatory Consultant',
        checklist: ['FSSAI Application / License', 'PCB Consent to Establish (CTE)', 'Water Quality Lab Test'],
      }),
      m('bank_application', 5, 4, 'Bank Loan Application', 'Submit term loan and working capital file along with subsidy eligibility note to lender.', {
        durationDays: 14,
        dependencies: ['feasibility_dpr'],
        responsible: 'CA / Debt Advisor',
        checklist: ['Bank Appraisal Application', 'Promoter Net Worth & KYC'],
      }),
      m('sanction_disbursement', 6, 4, 'Loan Sanction & Disbursement', 'Obtain bank sanction letter, execute documentation, infuse promoter margin, and initiate first tranche.', {
        durationDays: 30,
        dependencies: ['bank_application'],
        responsible: 'Promoter / Banking Liaison',
        checklist: ['Term Loan Sanction Letter', 'Promoter Equity Infusion Proof', 'Disbursement Request'],
      }),
      m('civil_construction', 7, 5, 'Civil Construction', 'Build food-grade epoxy flooring, insulated cold storage bays, processing hall, and ETP.', {
        durationDays: 60,
        dependencies: ['sanction_disbursement'],
        responsible: 'Civil Contractor',
        checklist: ['Food-Grade Building Completion Note', 'Cold Room PUF Panel Verification'],
      }),
      m('machinery_procurement', 8, 5, 'Machinery Procurement', 'Order pasteurizers, homogenizers, chillers, CIP unit, packaging lines, and refrigeration compressors.', {
        durationDays: 45,
        dependencies: ['sanction_disbursement'],
        checklist: ['Machinery Invoices / LCs', 'SS-304/316 Food-Grade Certifications'],
      }),
      m('machinery_installation', 9, 5, 'Machinery Installation', 'Install processing lines, insulated piping, steam boiler/chiller loop, and electrical panels.', {
        durationDays: 25,
        dependencies: ['civil_construction', 'machinery_procurement'],
        responsible: 'Dairy / Plant Engineer',
        checklist: ['Installation Completion Report', 'CIP & Hygiene Validation'],
      }),
      m('utilities_quality', 10, 6, 'Utilities & Quality Systems', 'Commission ETP, food testing lab, HACCP/ISO hygiene SOPs, cold chain telemetry, and power supply.', {
        durationDays: 18,
        dependencies: ['machinery_installation', 'food_approvals'],
        responsible: 'QA / Utility Manager',
        checklist: ['FSSAI Final License / Inspection', 'QA Lab & ETP Operational Log'],
      }),
      m('trial_production', 11, 6, 'Trial Production', 'Run pilot batches, test shelf life, microbial parameters, and packaging seal integrity.', {
        durationDays: 10,
        dependencies: ['utilities_quality'],
        responsible: 'Production Head',
        checklist: ['Pilot Batch Quality Report', 'Yield & Wastage Calibration'],
      }),
      m('commercial_production', 12, 6, 'Commercial Production Commenced', 'Start full commercial processing & cold-chain dispatch and submit COD confirmation to lender.', {
        durationDays: 7,
        dependencies: ['trial_production'],
        responsible: 'Promoter',
        checklist: ['Commercial Operations Certificate', 'First Dispatch & Subsidy Claim Filing'],
      }),
    ],
  },
  {
    templateId: 'hospital_healthcare_v1',
    version: '1.0.0',
    industry: 'Pharmaceuticals & Healthcare',
    industryAliases: ['hospital', 'healthcare', 'medical', 'clinic', 'pharma', 'diagnostics'],
    projectTypes: [
      'Multi-Specialty Hospital Project',
      'Diagnostic & Specialty Care Centre',
      'Pharmaceutical / Medical Unit',
    ],
    applicableNatures: ['Greenfield', 'Expansion'],
    scaleNotes: 'Covers Clinical Establishment Act, Fire NOC, Biomedical Waste, and AERB radiology clearances.',
    description:
      'Healthcare project execution roadmap from bed-capacity & catchment study through clinical licensing, hospital building readiness, medical equipment commissioning, and launch.',
    milestones: [
      m('catchment_study', 1, 0, 'Market & Catchment Assessment', 'Evaluate district bed gap, specialty demand, doctor availability, and insurance/CGHS empanelment scope.', {
        durationDays: 14,
        responsible: 'Promoter / Healthcare Advisor',
        checklist: ['Specialty & Bed-Mix Feasibility Note', 'Catchment Demographic Brief'],
      }),
      m('land_building_id', 2, 1, 'Land / Building Identification', 'Secure hospital-zoned land or lease structurally compliant commercial building with ambulance access.', {
        durationDays: 25,
        dependencies: ['catchment_study'],
        checklist: ['Property Title / Long-Term Hospital Lease', 'Municipal Building Approval'],
      }),
      m('hospital_dpr', 3, 2, 'Hospital Planning & DPR', 'Prepare architectural bed zoning, medical equipment BOQ, staffing plan, and bankable DPR/CMA.', {
        durationDays: 21,
        dependencies: ['land_building_id'],
        responsible: 'Healthcare DPR Consultant / CA',
        checklist: ['Hospital DPR & 7-Year Projections', 'Medical Equipment Quotations'],
      }),
      m('healthcare_licensing', 4, 3, 'Healthcare Approvals & Licensing', 'Apply for Clinical Establishment registration, Fire NOC, Biomedical Waste tie-up, and AERB layout (CT/X-ray).', {
        durationDays: 45,
        dependencies: ['land_building_id'],
        responsible: 'Hospital Compliance Lead',
        checklist: ['Fire NOC (Hospital Category)', 'Biomedical Waste Agreement', 'AERB / Pharmacy License Filings'],
      }),
      m('funding_application', 5, 4, 'Funding Application', 'Submit term loan and medical equipment finance dossier to banks or NBFC healthcare desks.', {
        durationDays: 14,
        dependencies: ['hospital_dpr'],
        responsible: 'CA / Debt Advisor',
        checklist: ['Bank Application Dossier', 'Promoter Doctor / Trustee KYC'],
      }),
      m('loan_sanction_docs', 6, 4, 'Loan Sanction & Documentation', 'Execute sanction terms, equipment hypothecation, security creation, and first disbursement tranche.', {
        durationDays: 30,
        dependencies: ['funding_application'],
        responsible: 'Promoter / Banking Liaison',
        checklist: ['Sanction Letter Acceptance', 'Loan & Hypothecation Deed'],
      }),
      m('building_readiness', 7, 5, 'Construction / Building Readiness', 'Complete modular OTs, ICU medical gas pipeline (MGPS), HVAC clean air, lifts, and radiation shielding.', {
        durationDays: 65,
        dependencies: ['loan_sanction_docs'],
        responsible: 'Hospital MEP & Civil Engineer',
        checklist: ['MGPS & Modular OT Completion', 'Backup DG & UPS Readiness'],
      }),
      m('medical_equip_proc', 8, 5, 'Medical Equipment Procurement', 'Procure imaging (CT/MRI/X-ray), ICU ventilators, monitors, OT tables, CSSD, and lab analyzers.', {
        durationDays: 40,
        dependencies: ['loan_sanction_docs'],
        checklist: ['Equipment POs & Delivery Challans', 'Calibration & Warranty Certificates'],
      }),
      m('equip_installation', 9, 5, 'Equipment Installation', 'Install, calibrate, and commission biomedical systems along with HIS/EMR hospital software.', {
        durationDays: 21,
        dependencies: ['building_readiness', 'medical_equip_proc'],
        responsible: 'Biomedical Engineer',
        checklist: ['Biomedical Installation Sign-Off', 'Radiation Safety Verification (AERB)'],
      }),
      m('staff_ops_setup', 10, 6, 'Staff Recruitment & Operational Setup', 'Onboard consultants, nursing staff, technicians, pharmacy inventory, and emergency protocols.', {
        durationDays: 25,
        dependencies: ['building_readiness'],
        responsible: 'Medical Superintendent / HR',
        checklist: ['Medical & Nursing Roster', 'NABH Pre-Entry SOP Manual'],
      }),
      m('inspections_approvals', 11, 6, 'Required Inspections / Approvals', 'Complete final DMHO / Clinical Establishment inspection, final Fire clearance, and drug retail license.', {
        durationDays: 15,
        dependencies: ['equip_installation', 'staff_ops_setup', 'healthcare_licensing'],
        responsible: 'Compliance Officer',
        checklist: ['Clinical Establishment Certificate', 'Retail Pharmacy & Fire Final NOC'],
      }),
      m('hospital_commenced', 12, 6, 'Hospital Operations Commenced', 'Open OPD/IPD admissions and emergency services, and record operational commencement date.', {
        durationDays: 7,
        dependencies: ['inspections_approvals'],
        responsible: 'Promoter / Medical Director',
        checklist: ['Hospital Launch Notice', 'Insurance / TPA Empanelment Submissions'],
      }),
    ],
  },
  {
    templateId: 'manufacturing_unit_v1',
    version: '1.0.0',
    industry: 'Manufacturing & Heavy Industry',
    industryAliases: [
      'manufacturing',
      'heavy industry',
      'textiles',
      'apparel',
      'chemicals',
      'specialty chemicals',
      'engineering',
      'plastics',
      'packaging',
      'steel',
    ],
    projectTypes: [
      'Industrial Manufacturing Unit',
      'Engineering / Auto Component Plant',
      'Textiles / Garment Facility',
      'Chemicals / Packaging Plant',
    ],
    applicableNatures: ['Greenfield', 'Expansion'],
    scaleNotes: 'Projects above ₹25 Cr or red-category processes include enhanced PCB / environmental clearances.',
    description:
      'Industrial manufacturing execution journey from product/market planning through factory licensing, lender syndication, civil & machinery commissioning, and commercial production.',
    milestones: [
      m('mkt_product_plan', 1, 0, 'Market Research & Product Planning', 'Define target capacity, product specifications, raw material supply chain, and B2B buyer commitments.', {
        durationDays: 14,
        responsible: 'Promoter',
        checklist: ['Product Mix & Capacity Plan', 'Raw Material & Off-take LOIs'],
      }),
      m('land_site_sel', 2, 1, 'Land & Site Selection', 'Acquire industrial estate plot (MIDC/TSIIC/KIADB/GIDC) or convert land with power & road access.', {
        durationDays: 25,
        dependencies: ['mkt_product_plan'],
        checklist: ['Allotment Letter / Sale Deed', 'Power Feasibility Letter'],
      }),
      m('tech_feasibility_dpr', 3, 2, 'Technical Feasibility & DPR', 'Complete cost breakup, machinery quotations, means of finance, and bankable DPR/CMA.', {
        durationDays: 21,
        dependencies: ['land_site_sel'],
        responsible: 'DPR Consultant / CA',
        checklist: ['DPR & CMA Projections', 'OEM Machinery Proforma Invoices'],
      }),
      m('approvals_licensing', 4, 3, 'Approvals & Licensing', 'Obtain State PCB Consent to Establish, Factory Inspectorate plan approval, Fire NOC, and Udyam/GST.', {
        durationDays: 35,
        dependencies: ['land_site_sel'],
        responsible: 'Industrial Compliance Advisor',
        checklist: ['PCB CTE', 'Factory Plan Approval', 'Udyam & Local Building Permit'],
      }),
      m('bank_loan_app', 5, 4, 'Bank Loan Application', 'Lodge institutional term loan & working capital request with Inisio teaser, DPR, and promoter KYC.', {
        durationDays: 14,
        dependencies: ['tech_feasibility_dpr'],
        responsible: 'CA / Debt Advisor',
        checklist: ['Loan Application Pack', 'Collateral Title & Valuation Papers'],
      }),
      m('loan_sanction_disb', 6, 4, 'Loan Sanction & Disbursement', 'Complete credit committee approval, execute sanction & security docs, and draw down capex tranche.', {
        durationDays: 30,
        dependencies: ['bank_loan_app'],
        responsible: 'Promoter / Banking Liaison',
        checklist: ['Bank Sanction Letter', 'Promoter Equity Margin Certificate'],
      }),
      m('civil_const', 7, 5, 'Civil Construction', 'Construct PEB industrial shed, machine foundations, crane bays, storage yard, and admin block.', {
        durationDays: 60,
        dependencies: ['loan_sanction_disb'],
        responsible: 'Civil / PEB Contractor',
        checklist: ['PEB & Foundation Completion Report', 'Transformer Yard Civil Work'],
      }),
      m('machinery_proc', 8, 5, 'Machinery Procurement', 'Release machine orders, inspect FAT, complete import/domestic logistics, and insure transit.', {
        durationDays: 45,
        dependencies: ['loan_sanction_disb'],
        checklist: ['POs & Supplier Tax Invoices', 'Marine / Transit Insurance'],
      }),
      m('install_utilities', 9, 5, 'Installation & Utilities', 'Erect production machines, HT transformer/DG set, compressed air, chillers, and ETP/STP utilities.', {
        durationDays: 25,
        dependencies: ['civil_const', 'machinery_proc'],
        responsible: 'Plant / Electrical Engineer',
        checklist: ['CEIG Electrical Safety Approval', 'Utility & Machine Commissioning Log'],
      }),
      m('quality_safety', 10, 6, 'Quality / Safety Readiness', 'Implement QC testing lab, PPE/machine guarding, EHS SOPs, and obtain PCB Consent to Operate.', {
        durationDays: 15,
        dependencies: ['install_utilities', 'approvals_licensing'],
        responsible: 'Quality & EHS Lead',
        checklist: ['PCB Consent to Operate (CTO)', 'Factory License & QC Calibration'],
      }),
      m('trial_prod', 11, 6, 'Trial Production', 'Run dry & wet production trials, inspect tolerance/yield, and validate cycle times.', {
        durationDays: 10,
        dependencies: ['quality_safety'],
        responsible: 'Production Manager',
        checklist: ['Trial Batch Inspection Sheet', 'Sample Customer Approval'],
      }),
      m('comm_prod', 12, 6, 'Commercial Production Commenced', 'Launch continuous commercial production and file COD declaration with lender.', {
        durationDays: 7,
        dependencies: ['trial_prod'],
        responsible: 'Promoter',
        checklist: ['COD Declaration Certificate', 'First Commercial Tax Invoice'],
      }),
    ],
  },
  {
    templateId: 'solar_renewable_v1',
    version: '1.0.0',
    industry: 'Solar & Wind Power Infrastructure',
    industryAliases: ['solar', 'wind', 'renewable', 'power', 'rooftop', 'open access'],
    projectTypes: ['Ground-Mounted Solar / Open Access Plant', 'C&I Captive Solar / Wind Hybrid'],
    applicableNatures: ['Greenfield', 'Expansion'],
    scaleNotes: 'Includes DISCOM / SLDC connectivity, CEIG inspection, and PPA/open-access execution.',
    description:
      'Renewable power execution journey covering irradiation study, DISCOM evacuation connectivity, lender syndication, BOS/module erection, CEIG clearance, and grid synchronization.',
    milestones: [
      m('resource_ppa', 1, 0, 'Resource Assessment & Off-take / PPA Planning', 'Run solar PVsyst / wind yield study and secure PPA or group-captive off-take term sheets.', {
        durationDays: 14,
        responsible: 'Promoter / Energy Advisor',
        checklist: ['PVsyst Energy Yield Report', 'Draft PPA / Off-take Term Sheet'],
      }),
      m('land_evacuation', 2, 1, 'Land Aggregation & Grid Connectivity', 'Lease/acquire shadow-free land near substation and apply for DISCOM/STU evacuation connectivity.', {
        durationDays: 28,
        dependencies: ['resource_ppa'],
        checklist: ['Land Lease / Right-of-Way Docs', 'Substation Connectivity Application'],
      }),
      m('solar_dpr', 3, 2, 'Feasibility, TEV & DPR', 'Complete EPC quotes, tariff sensitivity, DSCR modeling, and bankable DPR.', {
        durationDays: 18,
        dependencies: ['land_evacuation'],
        responsible: 'DPR / Solar Technical Consultant',
        checklist: ['Solar DPR & Financial Model', 'Tier-1 Module & Inverter Quotes'],
      }),
      m('power_approvals', 4, 3, 'Statutory & Connectivity Approvals', 'Secure grid connectivity approval, CEIG drawing sanction, and state nodal agency registration.', {
        durationDays: 35,
        dependencies: ['land_evacuation'],
        responsible: 'Regulatory / EPC Lead',
        checklist: ['Grid Connectivity Sanction', 'CEIG Drawing Approval', 'State RE Nodal Registration'],
      }),
      m('solar_loan_app', 5, 4, 'Bank / IREDA Loan Application', 'Submit project finance application to PSU bank, IREDA, or green-energy NBFC.', {
        durationDays: 14,
        dependencies: ['solar_dpr'],
        responsible: 'CA / Debt Advisor',
        checklist: ['Lender Application Dossier', 'Signed PPA / Captive Agreement'],
      }),
      m('solar_sanction', 6, 4, 'Loan Sanction & Financial Closure', 'Finalize sanction, trust & retention account (TRA), equity infusion, and LCs for modules.', {
        durationDays: 30,
        dependencies: ['solar_loan_app'],
        responsible: 'Promoter / Banking Liaison',
        checklist: ['Sanction Letter', 'TRA Agreement & Equity Proof'],
      }),
      m('site_civil_mms', 7, 5, 'Site Grading & MMS Foundations', 'Complete fencing, module mounting structure (MMS) piling, control room, and inverter foundations.', {
        durationDays: 35,
        dependencies: ['solar_sanction'],
        checklist: ['Pull-out & Pile Test Report', 'Control Room Civil Completion'],
      }),
      m('module_bos_proc', 8, 5, 'PV Modules, Inverters & BOS Procurement', 'Procure ALMM-compliant modules, string/central inverters, transformers, and HT cables.', {
        durationDays: 35,
        dependencies: ['solar_sanction'],
        checklist: ['ALMM Module Flash Test Reports', 'Transformer Test Certificates'],
      }),
      m('erection_bay', 9, 5, 'Plant Erection & Evacuation Line', 'Mount modules, wire DC/AC strings, erect bay extension, and install ABT metering.', {
        durationDays: 30,
        dependencies: ['site_civil_mms', 'module_bos_proc'],
        responsible: 'EPC Project Manager',
        checklist: ['String Voc / IR Test Sheet', 'Evacuation Line & Bay Readiness'],
      }),
      m('ceig_inspection', 10, 6, 'CEIG & DISCOM Commissioning Inspection', 'Obtain Chief Electrical Inspector (CEIG) charging approval and utility synchronization witness.', {
        durationDays: 14,
        dependencies: ['erection_bay', 'power_approvals'],
        responsible: 'Electrical Safety Lead',
        checklist: ['CEIG Charging Permission', 'Joint Meter Sealing Report'],
      }),
      m('grid_sync_trial', 11, 6, 'Grid Synchronization & Performance Trial', 'Synchronize plant to grid and complete PR / generation stabilization checks.', {
        durationDays: 7,
        dependencies: ['ceig_inspection'],
        checklist: ['Synchronization Certificate', '7-Day Generation Telemetry'],
      }),
      m('solar_cod', 12, 6, 'Commercial Power Generation Commenced (COD)', 'Receive official COD certificate from DISCOM and initiate energy billing.', {
        durationDays: 5,
        dependencies: ['grid_sync_trial'],
        responsible: 'Promoter',
        checklist: ['Official COD Certificate', 'First Monthly Power Generation Invoice'],
      }),
    ],
  },
  {
    templateId: 'logistics_warehousing_v1',
    version: '1.0.0',
    industry: 'Logistics & Warehousing',
    industryAliases: ['logistics', 'warehousing', 'warehouse', 'supply chain', 'cold storage', 'park'],
    projectTypes: ['Grade-A Industrial / Logistics Park', 'Agri / Bonded Warehouse Facility'],
    applicableNatures: ['Greenfield', 'Expansion'],
    scaleNotes: 'Supports LRD / Warehousing subsidy structuring and fire/floor-load compliance.',
    description:
      'Logistics and warehousing execution journey covering corridor demand, highway-frontage land conversion, PEB high-bay construction, racking/WMS setup, and tenant go-live.',
    milestones: [
      m('corridor_study', 1, 0, 'Corridor Demand & Tenant Positioning', 'Assess logistics corridor demand, clear height specs, dock ratio, and anchor 3PL interest.', {
        durationDays: 14,
        checklist: ['Corridor Yield & Rental Study', 'Anchor Tenant LOI'],
      }),
      m('highway_land', 2, 1, 'Land Acquisition & NH/SH Access Approval', 'Acquire/lease plot with highway access clearance and CLU / non-agricultural conversion.', {
        durationDays: 28,
        dependencies: ['corridor_study'],
        checklist: ['Land Title & CLU Certificate', 'Highway Access Permission'],
      }),
      m('warehouse_dpr', 3, 2, 'Design Engineering & DPR', 'Prepare PEB structural specs, FM2 flooring estimates, racking/MHE budget, and bankable DPR.', {
        durationDays: 20,
        dependencies: ['highway_land'],
        responsible: 'DPR Consultant / CA',
        checklist: ['Logistics DPR & Rental Cashflows', 'PEB & Flooring BOQ Quotes'],
      }),
      m('infra_approvals', 4, 3, 'Building Plan, Fire NOC & Regulatory Approvals', 'Secure Town Planning / local authority layout sanction, high-hazard Fire NOC, and WDRA (if agri).', {
        durationDays: 35,
        dependencies: ['highway_land'],
        checklist: ['Sanctioned Building Plan', 'Provisional Fire NOC'],
      }),
      m('warehouse_loan_app', 5, 4, 'Term Loan / Infra Funding Application', 'Submit infrastructure term loan or warehousing subsidy dossier to bank/NBFC.', {
        durationDays: 14,
        dependencies: ['warehouse_dpr'],
        responsible: 'CA / Debt Advisor',
        checklist: ['Loan Application & CMA', 'Collateral Valuation Reports'],
      }),
      m('warehouse_sanction', 6, 4, 'Loan Sanction & Disbursement', 'Complete sanction documentation, promoter margin contribution, and construction drawdown.', {
        durationDays: 28,
        dependencies: ['warehouse_loan_app'],
        checklist: ['Sanction Letter', 'Margin Infusion Proof'],
      }),
      m('peb_flooring', 7, 5, 'PEB Structure, Docks & FM2 Flooring', 'Construct structural steel shed, dock levellers, laser-screeded FM2 flooring, and apron yard.', {
        durationDays: 60,
        dependencies: ['warehouse_sanction'],
        checklist: ['PEB Erection & FM2 Flatness Report', 'Stormwater & Apron Completion'],
      }),
      m('racking_mhe_proc', 8, 5, 'Racking, Dock Equipment & Fire System Procurement', 'Procure heavy-duty pallet racking, forklifts/MHE, dock levellers, sprinklers, and CCTV.', {
        durationDays: 35,
        dependencies: ['warehouse_sanction'],
        checklist: ['MHE & Racking POs', 'Fire Sprinkler Equipment Specs'],
      }),
      m('wms_fire_install', 9, 5, 'Racking, Fire Safety & WMS Installation', 'Install sprinkler grid, smoke vents, dock doors, racking bays, and warehouse IT/WMS.', {
        durationDays: 25,
        dependencies: ['peb_flooring', 'racking_mhe_proc'],
        checklist: ['Sprinkler Hydro-Test Certificate', 'WMS & Access Control Readiness'],
      }),
      m('occupancy_fire_cert', 10, 6, 'Occupancy & Final Fire Inspections', 'Obtain Completion/Occupancy certificate, final Fire NOC, and safety sign-off.', {
        durationDays: 15,
        dependencies: ['wms_fire_install', 'infra_approvals'],
        checklist: ['Final Fire Compliance NOC', 'Building Occupancy Certificate'],
      }),
      m('trial_dispatch', 11, 6, 'Trial Rack Loading & Dispatch Run', 'Test dock turnaround, MHE aisle clearance, WMS barcode sync, and fire drills.', {
        durationDays: 7,
        dependencies: ['occupancy_fire_cert'],
        checklist: ['Rack Load Sign-Off', 'Pilot Dispatch Log'],
      }),
      m('warehouse_live', 12, 6, 'Commercial Warehousing Operations Commenced', 'Hand over operational bays to clients/3PL operations and notify lender of COD.', {
        durationDays: 5,
        dependencies: ['trial_dispatch'],
        checklist: ['Lease Handover / Go-Live Certificate', 'First Storage Billing Invoice'],
      }),
    ],
  },
  {
    templateId: 'general_project_execution_v1',
    version: '1.0.0',
    industry: 'Other Greenfield Sector',
    industryAliases: ['other', 'general', 'real estate', 'hospitality', 'hotels', 'data centers', 'services'],
    projectTypes: [
      'Greenfield Commercial / Industrial Project',
      'Service / Infrastructure Facility',
      'Business Expansion Project',
    ],
    applicableNatures: ['Greenfield', 'Expansion'],
    scaleNotes: 'Adaptable multi-sector 7-stage execution blueprint.',
    description:
      'Configurable multi-sector project execution journey guiding planning, site readiness, statutory approvals, institutional funding, implementation, and go-live.',
    milestones: [
      m('gen_market', 1, 0, 'Market Research & Concept Validation', 'Validate customer demand, pricing economics, and location suitability.', {
        durationDays: 14,
        checklist: ['Market Concept Note'],
      }),
      m('gen_land', 2, 1, 'Land / Premises Identification & Site Readiness', 'Secure site ownership/lease, zoning confirmation, and basic utility access.', {
        durationDays: 25,
        dependencies: ['gen_market'],
        checklist: ['Site Ownership / Lease Deed'],
      }),
      m('gen_dpr', 3, 2, 'Feasibility Assessment, Capex Estimates & DPR', 'Complete Inisio project assessment, cost quotations, promoter equity plan, and bankable DPR.', {
        durationDays: 21,
        dependencies: ['gen_land'],
        responsible: 'DPR Consultant / CA',
        checklist: ['DPR & CMA Projections', 'Vendor Capex Quotations'],
      }),
      m('gen_approvals', 4, 3, 'Statutory Approvals & Sector Licensing', 'Obtain municipal, environmental/PCB, fire safety, and sector-specific operating licenses.', {
        durationDays: 35,
        dependencies: ['gen_land'],
        checklist: ['Statutory License & NOC File'],
      }),
      m('gen_loan_app', 5, 4, 'Bank / Lender Funding Application', 'Submit project dossier, KYC, collateral, and CMA file to target financial institutions.', {
        durationDays: 14,
        dependencies: ['gen_dpr'],
        responsible: 'CA / Debt Advisor',
        checklist: ['Submitted Loan Dossier'],
      }),
      m('gen_sanction', 6, 4, 'Loan Sanction & Disbursement', 'Receive sanction letter, execute security agreements, infuse margin, and unlock disbursement.', {
        durationDays: 30,
        dependencies: ['gen_loan_app'],
        checklist: ['Sanction Letter & Margin Receipt'],
      }),
      m('gen_civil', 7, 5, 'Civil Works & Infrastructure Setup', 'Execute building construction, interior fit-outs, and site infrastructure.', {
        durationDays: 55,
        dependencies: ['gen_sanction'],
        checklist: ['Civil Progress / Engineer Certificate'],
      }),
      m('gen_proc', 8, 5, 'Equipment & Technology Procurement', 'Procure core plant, equipment, IT systems, and furnishings.', {
        durationDays: 40,
        dependencies: ['gen_sanction'],
        checklist: ['Equipment POs & Invoices'],
      }),
      m('gen_install', 9, 5, 'Installation, Utilities & Testing', 'Complete installation, power/water hookups, and pre-launch system testing.', {
        durationDays: 20,
        dependencies: ['gen_civil', 'gen_proc'],
        checklist: ['Installation Sign-off'],
      }),
      m('gen_inspect', 10, 6, 'Final Inspections & Compliance Sign-Off', 'Clear final safety, statutory, and quality inspections prior to launch.', {
        durationDays: 14,
        dependencies: ['gen_install', 'gen_approvals'],
        checklist: ['Final Compliance Clearances'],
      }),
      m('gen_trial', 11, 6, 'Trial Operations / Pilot Run', 'Execute dry run, staff readiness verification, and operational QA checks.', {
        durationDays: 10,
        dependencies: ['gen_inspect'],
        checklist: ['Trial Run Sign-Off'],
      }),
      m('gen_commenced', 12, 6, 'Commercial Operations Commenced', 'Launch full commercial operations and submit commencement confirmation.', {
        durationDays: 5,
        dependencies: ['gen_trial'],
        checklist: ['Commercial Launch / COD Certificate'],
      }),
    ],
  },
];

export const resolveJourneyTemplate = ({ industry = '', projectType = '', projectNature = 'Greenfield', estimatedCostCr = 0 } = {}) => {
  const normInd = String(industry || '').trim().toLowerCase();
  const normType = String(projectType || '').trim().toLowerCase();
  const combined = `${normInd} ${normType}`.trim();

  // Direct project-type / keyword match first so sub-types (e.g. LPG vs Dairy vs Hospital) match accurately
  const directTypeKeywords = [
    { id: 'lpg_bottling_gas_v1', tokens: ['lpg', 'bottling', 'gas distribution', 'cng', 'cbg', 'bio-gas', 'fuel'] },
    { id: 'hospital_healthcare_v1', tokens: ['hospital', 'clinic', 'healthcare', 'medical', 'diagnostic', 'nursing home'] },
    { id: 'food_processing_dairy_v1', tokens: ['dairy', 'milk', 'food processing', 'cold chain', 'bakery', 'rice mill', 'beverage'] },
    { id: 'solar_renewable_v1', tokens: ['solar', 'wind', 'photovoltaic', 'power plant'] },
    { id: 'logistics_warehousing_v1', tokens: ['warehouse', 'warehousing', 'logistics', 'supply chain hub'] },
    { id: 'manufacturing_unit_v1', tokens: ['manufacturing', 'factory', 'textile', 'chemical', 'engineering', 'plastics', 'steel', 'packaging'] },
  ];

  let matchedTemplate = null;
  for (const rule of directTypeKeywords) {
    if (rule.tokens.some((tok) => combined.includes(tok))) {
      matchedTemplate = INDUSTRY_JOURNEY_TEMPLATES.find((t) => t.templateId === rule.id) || null;
      if (matchedTemplate) break;
    }
  }

  if (!matchedTemplate && normInd) {
    matchedTemplate =
      INDUSTRY_JOURNEY_TEMPLATES.find(
        (t) =>
          t.industry.toLowerCase() === normInd ||
          t.industryAliases.some((alias) => normInd.includes(alias))
      ) || null;
  }

  if (!matchedTemplate) {
    matchedTemplate = INDUSTRY_JOURNEY_TEMPLATES[INDUSTRY_JOURNEY_TEMPLATES.length - 1];
  }

  const costNum = Number(estimatedCostCr) || 0;
  const isExpansion = String(projectNature || '').toLowerCase() === 'expansion';
  const scaleTier = costNum >= 25 ? 'Large Scale (₹25+ Cr)' : costNum >= 5 ? 'Mid-Scale (₹5–25 Cr)' : 'MSME / Emerging (<₹5 Cr)';

  // Clone and apply Greenfield/Expansion + Project Scale customizations cleanly
  const adaptedMilestones = matchedTemplate.milestones.map((item) => {
    const cloned = {
      ...item,
      dependencies: [...(item.dependencies || [])],
      defaultDocumentChecklist: [...(item.defaultDocumentChecklist || [])],
    };

    if (isExpansion && item.stage === EXECUTION_STAGES[1]) {
      cloned.isOptional = true;
      cloned.description = `${cloned.description} (Expansion mode: mark Not Applicable if executing within existing premises.)`;
      cloned.suggestedDurationDays = Math.max(7, Math.round(cloned.suggestedDurationDays * 0.6));
    }

    if (costNum >= 25 && item.stage === EXECUTION_STAGES[3]) {
      cloned.weight = 1.5;
      cloned.suggestedDurationDays = Math.round(cloned.suggestedDurationDays * 1.25);
      if (!cloned.defaultDocumentChecklist.includes('EIA / Environmental Clearance Assessment')) {
        cloned.defaultDocumentChecklist.push('EIA / Environmental Clearance Assessment');
      }
    }

    return cloned;
  });

  return {
    ...matchedTemplate,
    resolvedNature: isExpansion ? 'Expansion' : 'Greenfield',
    scaleTier,
    milestones: adaptedMilestones,
  };
};

export const listJourneyTemplateSummaries = () =>
  INDUSTRY_JOURNEY_TEMPLATES.map((t) => ({
    templateId: t.templateId,
    version: t.version,
    industry: t.industry,
    industryAliases: t.industryAliases,
    projectTypes: t.projectTypes,
    applicableNatures: t.applicableNatures,
    scaleNotes: t.scaleNotes,
    description: t.description,
    milestoneCount: t.milestones.length,
  }));

export default {
  EXECUTION_STAGES,
  MILESTONE_STATUSES,
  INDUSTRY_JOURNEY_TEMPLATES,
  resolveJourneyTemplate,
  listJourneyTemplateSummaries,
};
