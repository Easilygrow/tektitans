import { useEffect, useState } from 'react';
import { api, download } from '../../api/client';
import { ErrorBox, Icon, Modal, Spinner, useToast } from '../../components/ui';

// Super admin: look at a company's business document (PDF or image) inside the page, then download it if needed.
export default function DocViewer({ company, onClose }) {
  const toast = useToast();
  const [file, setFile] = useState(null); // { url, type }
  const [error, setError] = useState(null);
  const path = `/admin/companies/${company._id}/document`;
  const name = company.document?.name || 'document';

  useEffect(() => {
    let url = null;
    let live = true;
    api(path, { raw: true })
      .then((res) => res.blob())
      .then((blob) => { url = URL.createObjectURL(blob); if (live) setFile({ url, type: blob.type }); })
      .catch((e) => live && setError(e));
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [path]);

  const isImage = file?.type.startsWith('image/');
  return (
    <Modal title={`${company.name}: ${company.document?.kind || 'Business document'}`} width={960} onClose={onClose}
      footer={<><button className="pw-btn pw-btn--secondary" onClick={onClose}>Close</button><button className="pw-btn pw-btn--primary" disabled={!file} onClick={() => download(path, name).catch((e) => toast(e.message, 'error'))}><Icon name="download" size={18} />Download</button></>}>
      {error ? <ErrorBox error={error} /> : !file ? <Spinner /> : (
        <div className="doc-view">
          {isImage ? <img src={file.url} alt={name} /> : <iframe src={file.url} title={name} />}
          <span className="hint">{name}</span>
        </div>
      )}
    </Modal>
  );
}
