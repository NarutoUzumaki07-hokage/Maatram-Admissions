# Maatram KK360 Admissions --- Phase 0 Requirements

## 1. Phase 0 goal

Build the initial admissions system around the existing Google Form
intake process. Phase 0 focuses on the **Super Admin** experience.

The system has two separate backend services: 1. A Python FastAPI server
responsible for Google Sheets/Drive ingestion and OCR processing. 2. A
Next.js application responsible for the Super Admin frontend and CRUD
backend.

## 2. Existing application intake

Applicants submit their information through a Google Form. The form
contains: - Normal applicant information. - Google Drive links to the
applicant's documents.

## 3. Server 1 --- Ingestion and OCR (Python FastAPI)

This is a separate server dedicated to fetching application submissions
and processing documents.

### Processing flow

1.  Use the **Google Sheets API** to fetch recently submitted
    application rows.
2.  Read the Google Drive links provided in each row.
3.  Use the **Google Drive API** to download the linked documents.
4.  Store the downloaded files or otherwise retain them for processing.
5.  Preprocess documents using **OpenCV**, including:
    -   Checking document dimensions and aspect ratio/shape.
    -   Checking the document type.
    -   Correcting rotation when needed.
    -   Grayscale conversion and other required image preprocessing.
6.  Run OCR on the preprocessed documents.
7.  Parse and validate the extracted information.
8.  Calculate and retain OCR confidence scores.
9.  Identify and retain mismatches, missing documents, unclear
    documents, and other OCR issues.
10. Write the application data, OCR output, validation results,
    confidence scores, and relevant statuses to the database.

The purpose of this server is ingestion and OCR processing. It is
separate from the main Next.js application server.

## 4. Central database

The OCR server writes its results to the database. The main application
reads those records and performs CRUD operations against the same
application data.

The database needs to retain, at minimum, the information required
for: - Applicant/application records. - Submitted document references or
stored documents. - OCR-extracted information. - OCR confidence
scores. - Validation results and mismatches. - Missing or unclear
document flags. - Application eligibility and rejection status. -
Current application stage. - Processing status and history/log
information.

The detailed schema will be designed later.

## 5. Server 2 --- Main application (Next.js)

The main application is a **Next.js app** with: - The Super Admin
frontend. - The backend/API for CRUD operations. - Application and stage
management. - Access to the records written by the OCR server.

The CRUD operations are based on the database records populated by the
OCR server.

## 6. Roles and Phase 0 scope

The system is expected to have three roles. The roles explicitly
identified so far are: - **System Admin / Super Admin** - **Tele
Verification Admin**

Phase 0 focuses on the **Super Admin only**. Tele Verification Admin
functionality is not part of the current Phase 0 implementation.

The third role has not yet been specified.

## 7. Functional requirements discussed

### FR-01 --- Fetch applicant submissions

-   Fetch recently submitted application data from Google Sheets using
    the Google Sheets API.
-   Retrieve applicant documents through their Google Drive links using
    the Google Drive API.

### FR-02 --- Preprocess and perform OCR

-   Preprocess downloaded documents with OpenCV.
-   Check document shape/aspect ratio and document type.
-   Apply rotation correction, grayscale conversion, and other necessary
    preprocessing.
-   Perform OCR.
-   Parse and validate extracted information.
-   Generate confidence scores.
-   Identify mismatches, missing documents, and unclear documents.
-   Store the OCR output and related results in the database.

### FR-03 --- Global rejection rule

-   An application with 12th-grade marks **below 490** must be globally
    rejected.
-   The condition is strictly `< 490`; it is not `<= 490`.
-   An application with exactly 490 marks is not rejected by this rule.
-   Globally rejected applications must still be visible in the Super
    Admin dashboard.

### FR-04 --- Super Admin dashboard

The dashboard should show applicant data and the OCR server's output,
including: - Applications fetched. - Applications being processed by
OCR. - Applications with OCR problems. - OCR confidence scores and
validation information. - Applications requiring manual verification. -
Globally rejected applications. - Each application's current stage.

### FR-05 --- Manual verification

-   Flag an application when a document is missing.
-   Flag an application when a document is unclear or not readable.
-   Make applications requiring manual verification visible to the Super
    Admin.
-   Allow the Super Admin to review the application and OCR results.
-   After manual review, allow the Super Admin to move the application
    to the next stage when appropriate.

### FR-06 --- Server health and history

-   Show the health of the ingestion/OCR server.
-   Show the health of the main Next.js application server.
-   Show historical logs.
-   Show the current application stage.
-   Show how many applicants are in each stage.
-   Show OCR/processing issues and failures.

### FR-07 --- External Google Sheet export / backup

-   Export application data and relevant processing results to an
    external Google Sheet continuously, rather than relying only on an
    occasional manual export.
-   The backup should be useful if the application or a server fails.
-   The system should be designed to retry or recover exports that did
    not complete during a failure.

The exact export frequency, backup fields, and recovery procedure remain
to be specified.

### FR-08 --- Automatic and manual advancement

-   Automatic advancement is acceptable for applications that satisfy
    the configured conditions.
-   Admins must retain the ability to intervene and manage advancement
    manually.
-   The exact interaction for holding automatic advancement (for
    example, per-application control or another control pattern) still
    needs to be confirmed.

### FR-09 --- CRUD operations

-   Provide CRUD operations for application records through the Next.js
    backend.
-   The Super Admin dashboard must be able to display and manage the
    application records stored in the central database.

## 8. Example discussed

If 10 applicants submit the form: - The OCR server fetches the 10
submissions and processes their documents. - Suppose 8 applications have
clear documents, no identified mismatches, and high OCR confidence. -
Suppose the other 2 applications have issues, such as a missing document
or an unclear document. - Those 2 applications should be flagged for
manual verification. - The Super Admin reviews them and can move them to
the next stage after the review.

This is an illustrative example, not a fixed expected processing ratio.

## 9. Decisions and details still to be finalized

-   The exact third system role.
-   The precise manual hold/advance control behavior.
-   The OCR confidence thresholds and validation rules.
-   The exact Google Sheet backup columns and export/retry frequency.
-   Detailed database schema and relationships.
-   API endpoints and request/response contracts.
-   Non-functional requirements and measurable targets.
-   Detailed system architecture and deployment design.

------------------------------------------------------------------------

**Scope note:** This document records the requirements and design
details discussed so far. It does not add unconfirmed thresholds,
performance targets, uptime targets, or implementation decisions.
