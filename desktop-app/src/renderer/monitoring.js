function normalize(value) {
  return String(value || '').trim().toLocaleLowerCase();
}

function projectKey(document) {
  if (document.project_id) return `project:${document.project_id}`;
  return `legacy:${document.company_id || document.company_name || ''}|${document.customer_company || document.customer_name || ''}|${normalize(document.project_name || 'ไม่ระบุโปรเจกต์')}`;
}

function groupMonitoringDocuments(documents) {
  const groups = new Map();
  documents.forEach(document => {
    const key = projectKey(document);
    const group = groups.get(key) || { key, documents: [] };
    group.documents.push(document);
    groups.set(key, group);
  });
  return [...groups.values()].map(group => {
    const latest = group.documents.slice().sort((first, second) => `${second.issue_date || ''}|${second.updated_at || ''}|${second.revision || 0}`.localeCompare(`${first.issue_date || ''}|${first.updated_at || ''}|${first.revision || 0}`))[0];
    return {
      ...group,
      projectName: latest.project_name || 'ไม่ระบุชื่อโปรเจกต์',
      customerName: latest.customer_company || latest.customer_name || 'ไม่ระบุลูกค้า',
      companyName: latest.company_name || 'บริษัทผู้ขาย',
      status: latest.monitoring_status || 'completed',
      latest
    };
  });
}

function prepareMonitoringPage(documents, filters = {}) {
  const groups = groupMonitoringDocuments(documents);
  const query = normalize(filters.query);
  const projectName = normalize(filters.projectName);
  const customerName = normalize(filters.customerName);
  const status = filters.status || 'all';
  const filtered = groups.filter(group => {
    const searchableValues = [group.projectName, group.customerName, group.companyName, ...group.documents.flatMap(document => [document.project_name, document.customer_name, document.customer_company, document.company_name, document.number])];
    const matchesQuery = !query || searchableValues.some(value => normalize(value).includes(query));
    const matchesProject = !projectName || normalize(group.projectName).includes(projectName);
    const matchesCustomer = !customerName || group.documents.some(document => normalize(document.customer_name).includes(customerName));
    const matchesStatus = status === 'all' || (status === 'pending' ? group.status !== 'completed' : group.status === status);
    return matchesQuery && matchesProject && matchesCustomer && matchesStatus;
  });
  const sorted = filtered.sort((first, second) => {
    if (filters.sort === 'name_asc') return first.projectName.localeCompare(second.projectName, 'th');
    if (filters.sort === 'date_desc') return `${second.latest.issue_date || ''}`.localeCompare(`${first.latest.issue_date || ''}`);
    return `${second.latest.updated_at || ''}`.localeCompare(`${first.latest.updated_at || ''}`);
  });
  const pageSize = Math.max(1, Number(filters.pageSize) || 24);
  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const page = Math.min(Math.max(1, Number(filters.page) || 1), totalPages);
  return { projects: sorted.slice((page - 1) * pageSize, page * pageSize), total: sorted.length, totalPages, page, pageSize };
}

if (typeof module !== 'undefined') module.exports = { groupMonitoringDocuments, prepareMonitoringPage };