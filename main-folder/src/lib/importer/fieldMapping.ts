import type { DocumentCategory } from "./types.ts";

/**
 * Separate Google Forms -> Internal Schema field mapping configuration.
 * Matches headers case-insensitively by normalized substring/alias so CSV column
 * ordering, extra columns, or slight wording variations never break parsing.
 */
export interface FieldMappingRule {
  key: string;
  category:
    | "Metadata"
    | "Personal Information"
    | "Parent, Guardian & Sibling Details"
    | "Address Information"
    | "10th Academic Details"
    | "12th Academic Details"
    | "Interested Stream"
    | "Document References";
  required?: boolean;
  aliases: string[];
}

export const IMPORTER_FIELD_MAPPINGS: FieldMappingRule[] = [
  // Metadata
  { key: "source_timestamp", category: "Metadata", aliases: ["timestamp", "submitted at", "submission time"] },
  { key: "source_submission_id", category: "Metadata", aliases: ["submission id", "response id", "form response id"] },

  // A. Personal Information
  { key: "full_name", category: "Personal Information", required: true, aliases: ["full name", "applicant name", "student name", "name"] },
  { key: "dob", category: "Personal Information", aliases: ["date of birth", "dob", "birth date"] },
  { key: "gender", category: "Personal Information", aliases: ["gender", "sex"] },
  { key: "blood_group", category: "Personal Information", aliases: ["blood group"] },
  { key: "aadhaar_number", category: "Personal Information", aliases: ["aadhaar number", "aadhar number", "aadhaar", "aadhar"] },
  { key: "mobile", category: "Personal Information", required: true, aliases: ["mobile number", "phone number", "contact number", "mobile"] },
  { key: "email", category: "Personal Information", required: true, aliases: ["email address", "e-mail", "email"] },
  { key: "nationality", category: "Personal Information", aliases: ["nationality"] },
  { key: "community", category: "Personal Information", aliases: ["community / caste", "community", "caste"] },

  // B. Parent, Guardian and Sibling Details
  { key: "father_name", category: "Parent, Guardian & Sibling Details", aliases: ["father's name", "father name"] },
  { key: "father_occupation", category: "Parent, Guardian & Sibling Details", aliases: ["father's occupation", "father occupation"] },
  { key: "father_mobile", category: "Parent, Guardian & Sibling Details", aliases: ["father's mobile", "father mobile", "father phone"] },
  { key: "mother_name", category: "Parent, Guardian & Sibling Details", aliases: ["mother's name", "mother name"] },
  { key: "mother_occupation", category: "Parent, Guardian & Sibling Details", aliases: ["mother's occupation", "mother occupation"] },
  { key: "mother_mobile", category: "Parent, Guardian & Sibling Details", aliases: ["mother's mobile", "mother mobile", "mother phone"] },
  { key: "guardian_details", category: "Parent, Guardian & Sibling Details", aliases: ["guardian details", "guardian"] },
  { key: "annual_family_income", category: "Parent, Guardian & Sibling Details", aliases: ["annual family income", "family income", "annual income"] },
  { key: "sibling_info", category: "Parent, Guardian & Sibling Details", aliases: ["sibling information", "sibling details", "siblings"] },
  { key: "num_siblings", category: "Parent, Guardian & Sibling Details", aliases: ["number of siblings", "no. of siblings", "siblings count"] },

  // C. Address Information
  { key: "door_street", category: "Address Information", aliases: ["door number and street", "door no", "street"] },
  { key: "village_town", category: "Address Information", aliases: ["village / town", "village", "town", "city"] },
  { key: "district", category: "Address Information", aliases: ["district"] },
  { key: "state", category: "Address Information", aliases: ["state"] },
  { key: "pincode", category: "Address Information", aliases: ["pincode", "pin code", "postal code", "zip"] },
  { key: "communication_address", category: "Address Information", aliases: ["communication address", "present address"] },
  { key: "permanent_address", category: "Address Information", aliases: ["permanent address", "residential address", "address"] },

  // D. 10th Academic Details
  { key: "10th_school", category: "10th Academic Details", aliases: ["10th school name", "sslc school"] },
  { key: "10th_board", category: "10th Academic Details", aliases: ["10th board", "sslc board"] },
  { key: "10th_year", category: "10th Academic Details", aliases: ["10th year of passing", "10th passing year", "sslc year"] },
  { key: "10th_reg_no", category: "10th Academic Details", aliases: ["10th register number", "sslc register number", "10th reg"] },
  { key: "10th_tamil", category: "10th Academic Details", aliases: ["10th tamil", "sslc tamil"] },
  { key: "10th_english", category: "10th Academic Details", aliases: ["10th english", "sslc english"] },
  { key: "10th_maths", category: "10th Academic Details", aliases: ["10th mathematics", "10th maths", "sslc maths"] },
  { key: "10th_science", category: "10th Academic Details", aliases: ["10th science", "sslc science"] },
  { key: "10th_social", category: "10th Academic Details", aliases: ["10th social science", "10th social", "sslc social"] },
  { key: "10th_total", category: "10th Academic Details", aliases: ["10th total marks", "10th total", "sslc total"] },
  { key: "10th_max", category: "10th Academic Details", aliases: ["10th maximum marks", "10th max marks"] },
  { key: "10th_pct", category: "10th Academic Details", aliases: ["10th percentage", "sslc percentage"] },

  // E. 12th Academic Details (6 subjects)
  { key: "12th_school", category: "12th Academic Details", aliases: ["12th school name", "hsc school"] },
  { key: "12th_board", category: "12th Academic Details", aliases: ["12th board", "hsc board"] },
  { key: "12th_year", category: "12th Academic Details", aliases: ["12th year of passing", "12th passing year", "hsc year"] },
  { key: "12th_reg_no", category: "12th Academic Details", aliases: ["12th register number", "hsc register number", "12th reg"] },
  { key: "12th_group", category: "12th Academic Details", aliases: ["group / subject combination", "12th group", "subject combination"] },
  { key: "12th_sub1_name", category: "12th Academic Details", aliases: ["subject 1 name", "12th subject 1 name"] },
  { key: "12th_sub1_marks", category: "12th Academic Details", aliases: ["subject 1 marks", "12th subject 1 marks"] },
  { key: "12th_sub2_name", category: "12th Academic Details", aliases: ["subject 2 name", "12th subject 2 name"] },
  { key: "12th_sub2_marks", category: "12th Academic Details", aliases: ["subject 2 marks", "12th subject 2 marks"] },
  { key: "12th_sub3_name", category: "12th Academic Details", aliases: ["subject 3 name", "12th subject 3 name"] },
  { key: "12th_sub3_marks", category: "12th Academic Details", aliases: ["subject 3 marks", "12th subject 3 marks"] },
  { key: "12th_sub4_name", category: "12th Academic Details", aliases: ["subject 4 name", "12th subject 4 name"] },
  { key: "12th_sub4_marks", category: "12th Academic Details", aliases: ["subject 4 marks", "12th subject 4 marks"] },
  { key: "12th_sub5_name", category: "12th Academic Details", aliases: ["subject 5 name", "12th subject 5 name"] },
  { key: "12th_sub5_marks", category: "12th Academic Details", aliases: ["subject 5 marks", "12th subject 5 marks"] },
  { key: "12th_sub6_name", category: "12th Academic Details", aliases: ["subject 6 name", "12th subject 6 name"] },
  { key: "12th_sub6_marks", category: "12th Academic Details", aliases: ["subject 6 marks", "12th subject 6 marks"] },
  { key: "12th_total", category: "12th Academic Details", aliases: ["12th total marks", "12th total", "hsc total"] },
  { key: "12th_max", category: "12th Academic Details", aliases: ["12th maximum marks", "12th max marks"] },
  { key: "12th_pct", category: "12th Academic Details", aliases: ["12th percentage", "hsc percentage"] },

  // F. Interested Stream
  { key: "interested_stream", category: "Interested Stream", required: true, aliases: ["interested stream", "preferred stream", "stream"] },

  // G. Document References (Metadata only — never downloaded in Importer)
  { key: "doc_10th_marksheet", category: "Document References", aliases: ["10th marksheet", "sslc marksheet"] },
  { key: "doc_12th_marksheet", category: "Document References", aliases: ["12th marksheet", "hsc marksheet"] },
  { key: "doc_income_certificate", category: "Document References", aliases: ["family income certificate", "income certificate"] },
  { key: "doc_aadhaar_card", category: "Document References", aliases: ["aadhaar card", "aadhar card"] },
  { key: "doc_community_certificate", category: "Document References", aliases: ["community certificate"] },
];

export const DOCUMENT_KEY_TO_CATEGORY: Record<string, DocumentCategory> = {
  doc_10th_marksheet: "10th_marksheet",
  doc_12th_marksheet: "12th_marksheet",
  doc_income_certificate: "income_certificate",
  doc_aadhaar_card: "aadhaar_card",
  doc_community_certificate: "community_certificate",
};

function normalizeHeader(h: string): string {
  return h.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Resolves actual CSV headers to internal field keys regardless of column order.
 */
export function resolveHeaderMap(headers: string[]): {
  keyToHeader: Record<string, string>;
  unmappedHeaders: string[];
  missingRequiredKeys: string[];
} {
  const keyToHeader: Record<string, string> = {};
  const usedHeaders = new Set<string>();

  for (const rule of IMPORTER_FIELD_MAPPINGS) {
    for (const rawHeader of headers) {
      if (usedHeaders.has(rawHeader)) continue;
      const norm = normalizeHeader(rawHeader);
      if (rule.aliases.some((alias) => norm === alias || norm.includes(alias))) {
        keyToHeader[rule.key] = rawHeader;
        usedHeaders.add(rawHeader);
        break;
      }
    }
  }

  const unmappedHeaders = headers.filter((h) => !usedHeaders.has(h));
  const missingRequiredKeys = IMPORTER_FIELD_MAPPINGS.filter(
    (r) => r.required && !keyToHeader[r.key]
  ).map((r) => r.key);

  return { keyToHeader, unmappedHeaders, missingRequiredKeys };
}
