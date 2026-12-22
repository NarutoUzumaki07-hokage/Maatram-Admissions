# Synthetic data used for the visual references

[Reference index](README.md)

Use these synthetic response shapes in an isolated renderer. Only the fields consumed by the screens are populated. The dashboard, preview, applicant and review examples demonstrate independent states. They are not a reconciled production dataset. The image is an intentionally simple sample page.

- Intercept browser requests under `/api/` and use `data` keyed by the path after that prefix, excluding query parameters. For `preprocessor/image` serve `svg` as `image/svg+xml`. Block other outbound requests. All write responses in the screenshots were simulated.
- For Import Preview store `JSON.stringify({preview})` under `maatram_importer_preview` in sessionStorage and reload. Remove the key for the empty state. Simulate a successful commit with `{report}`.
- For the failed quality screen set both the document verdict and page status to `UNREADABLE` and set the page's reasons to `["Image too blurry"]`. For a missing document select Community in the résumé. For the empty queue return `{queue:[]}`.
- For the empty dashboard set `configured` false, return no batches, no tracking items and an empty scorer response. Desktop captures used en-IN and Asia/Kolkata.
- The displayed parsed résumé and inspector results can differ. The résumé reads precomputed comparisons while the inspector runs the local parser against raw detections.

```js
const id='demo-001', date='2026-01-09T10:00:00Z', name='Ananya Sample',file='Demo-12th.pdf';
const documents=['10th_marksheet','12th_marksheet','income_certificate','aadhaar_card'].map((category,i)=>({category,original_filename:i===1?file:category+'.pdf',drive_reference:'https://example.invalid/file/'+i}));
const personal={full_name:name,mobile:'0000000000',email:'sample@example.test',gender:'Female',dob:'2007-05-01',community:'Demo',aadhaar_masked:'XXXX XXXX 0000'};
const parents={father_name:'Sample Parent',mother_name:'Demo Parent',annual_family_income:72000},address={district:'Chennai',state:'Tamil Nadu',pincode:'600001'};
const acad={school_name:'Sample School',board:'State Board',year_of_passing:2026,register_number:'TEST-001',total_marks:510,max_marks:600,percentage:85,subjects:['English','Tamil','Maths','Physics','Chemistry','Biology'].map(name=>({name,marks:85}))};
const mapped={personal,parents,address,academic_10th:{...acad,total_marks:450,max_marks:500,percentage:90},academic_12th:acad,interested_stream:'Engineering',documents};
const records=['Needs Review','Valid','Duplicate','Invalid'].map((classification,i)=>({mapped:{...mapped,personal:{...personal,full_name:[name,'Kavin Sample','Meera Example','Demo Row'][i]},documents:i?documents.concat({category:'community_certificate',original_filename:'community.pdf'}):documents},row_number:i+2,classification,reasons:i===1?[]:['Check supporting evidence']}));
const preview={filename:'demo.csv',total_records:4,valid_count:1,needs_review_count:1,duplicate_count:1,invalid_count:1,unmapped_headers:[],missing_expected_fields:[],headers_detected:[],mapped_fields:{},records};
const applicants=records.slice(0,3).map(({mapped:m},i)=>({...m.personal,id:i?'demo-00'+(i+1):id,source_submission_id:'TEST-'+i,interested_stream:'Engineering',applicant_parents:parents,applicant_addresses:i===2?{district:'Salem'}:address,applicant_documents:m.documents,applicant_academics:[{...m.academic_10th,level:'10th'},{...acad,level:'12th'}]}));
const batch={id:'batch-001',filename:preview.filename,total_rows:4,imported_count:1,invalid_count:1,skipped_count:1,failed_count:0,duration_ms:185,status:'completed',created_at:date};
const report={batch_id:batch.id,filename:batch.filename,status:batch.status,total_processed:4,successfully_imported:1,skipped_duplicates:1,invalid_records:1,failed_records:0,duration_ms:185,imported_at:date};
const item={id:'doc12',applicant_id:id,applicant_name:name,original_filename:file,file_format:'PDF',file_size_bytes:100000,availability_status:'Available',processing_status:'Completed'};
const page={page_number:1,readability_status:'READABLE',readability_reasons:[],original_width:600,original_height:800,output_width:600,output_height:800,blur_variance:275,relative_image_path:'demo.png'};
const prep={...item,doc_id:item.id,page_count:1,pages:[page],duration_ms:184,readability_verdict:'READABLE',errors:[]};
const ocr={...item,doc_id:item.id,key:'demo',page_number:1,average_confidence:91,source_file_reference:file,cleaned_image_path:'demo.png',relative_raw_json_path:'demo.json'};
const texts=['HIGHER SECONDARY COURSE CERTIFICATE','REGISTER NO TEST-001','TOTAL MARKS 480'];
const raw={...ocr,full_text:texts.join('\n'),image_width:600,image_height:800,detections:texts.map((text,i)=>({text,confidence:i===2?68:96,low_confidence:i===2,bbox:[40,160+i*75,530,193+i*75]}))};
const svg='<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><rect width="600" height="800" fill="white"/><rect x="15" y="15" width="570" height="770" stroke="black" fill="none"/><text x="40" y="75" font-size="28">SYNTHETIC EXAMPLE</text>'+texts.map((t,i)=>'<text x="40" y="'+(185+i*75)+'" font-size="20">'+t+'</text>').join('')+'</svg>';
const parsed={...ocr,layout_type:'12th_marksheet',matched_count:0,missing_count:0,conflict_count:0,mismatch_count:1,fields:[{field:'12th Total Marks',form_value:'510',ocr_value:'480',confidence:68,verdict:'mismatch'}],subjects:[]};
const review={applicant_id:id,applicant_name:name,trust_score:74,verdict:'Flagged',in_manual_review:true,review_status:'pending',severity:'HIGH',caller_note:'Verify Class 12 total',rules_version:'1',disputed_image_path:'demo.png',disputed_field:'12th Total Marks',entered_value:'510',uploaded_value:'480',reasons:['Marks differ from the upload']};
const history={configured:true,batches:[batch],stats:{totalApplicants:3,totalImportedRecords:4,latestBatch:batch}};
const data={'importer/history':history,'importer/commit':{report},'importer/preview':{preview},applicants:{applicants},review:{queue:[review]},'fetcher/tracking':{items:[item],source_dir:'demo',checkpoint:{total_items:1,completed_count:1,missing_flagged_count:0}},preprocessor:{items:[prep],checkpoint:{total_items:1,completed_count:1,complete:true},ocr_queue:[page]},ocr:{items:[ocr]},'ocr/raw':raw,parser:{documents:[parsed]},scorer:{summary:{total_applicants:3,average_trust_score:85,verified_count:1,needs_review_count:1,manual_review_count:1,flagged_count:1},reports:[review,{...review,applicant_id:'demo-002',trust_score:96,verdict:'Verified',in_manual_review:false}]},'fetcher/status':{configured:true,profileInitialized:true,stats:{total_applicants:1,documents_detected:4,successfully_downloaded:2,failed_downloads:1,pending_downloads:1},applicants:[{applicant_id:id,full_name:name,interested_stream:'Engineering',documents:documents.map((d,i)=>({...d,id:i,fetch_status:['downloaded','pending_fetch','failed','downloaded'][i]}))}]},'fetcher/history':{logs:[{id:'test',applicants:{full_name:name},applicant_documents:{category:'12th_marksheet',file_size_bytes:100000,storage_path:'test'},attempt_number:1,status:'downloaded',duration_ms:745,created_at:date}]}};
```
