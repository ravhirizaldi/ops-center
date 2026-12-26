-- Extend only the original seed list. Preserve customized workspaces and existing files.
UPDATE app_settings SET value=json_insert(value,'$[#]','Quotation','$[#]','Invoice')
WHERE key='documentCategories' AND value='["Contract","Proposal","Statement of Work (SOW)","Purchase Order (PO)","Service Level Agreement (SLA)","Technical Documentation","Implementation Report","Maintenance Report","Meeting Minutes","Acceptance Document","Other"]';
