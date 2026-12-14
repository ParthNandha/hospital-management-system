import { useEffect, useMemo, useState } from 'react';
import { Avatar, Button, Space, Upload } from 'antd';
import { UploadOutlined, UserOutlined } from '@ant-design/icons';
import api from '../../shared/api';
import { fileUrl } from '../../shared/config';

export const MOBILE_RULE = { pattern: /^[+]?[0-9\s-]{10,17}$/, message: 'Enter a valid mobile number (10–15 digits)' };
export const GENDERS = ['Male', 'Female', 'Others'].map((g) => ({ value: g, label: g }));
export const MAX_IMAGE_MB = 5;

/** Profile image chooser (kept client-side until the form is submitted). value = File | undefined. */
export function ImagePicker({ value, onChange, current, shape = 'circle', size = 72 }) {
  const preview = useMemo(() => (value instanceof File ? URL.createObjectURL(value) : null), [value]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  return (
    <Space align="center" size={14}>
      <Avatar size={size} shape={shape} src={preview || fileUrl(current)} icon={<UserOutlined />} style={{ background: '#e6f6f5', color: '#0e9f9a', flexShrink: 0 }} />
      <Space orientation="vertical" size={2}>
        <Upload accept="image/png,image/jpeg,image/webp" showUploadList={false} maxCount={1} beforeUpload={(f) => { onChange?.(f); return false; }}>
          <Button icon={<UploadOutlined />}>{value || current ? 'Change image' : 'Upload image'}</Button>
        </Upload>
        <span className="muted" style={{ fontSize: 12 }}>{value instanceof File ? value.name : `JPG / PNG / WEBP, up to ${MAX_IMAGE_MB} MB`}</span>
      </Space>
    </Space>
  );
}

export const imageSizeRule = { validator: (_, f) => (f instanceof File && f.size > MAX_IMAGE_MB * 1024 * 1024 ? Promise.reject(new Error(`Image must be under ${MAX_IMAGE_MB} MB`)) : Promise.resolve()) };

/** Hospital departments (active only by default) + designations for DOCTOR / STAFF. */
export function useDeptAndDesignations(appliesTo, open = true) {
  const [departments, setDepartments] = useState([]);
  const [allDepartments, setAllDepartments] = useState([]);
  const [designations, setDesignations] = useState([]);
  useEffect(() => {
    if (!open) return;
    api.get('/hospital/departments').then((r) => { setAllDepartments(r.data); setDepartments(r.data.filter((d) => d.status_flag)); }).catch(() => {});
    api.get('/masters/designations', { params: { applies_to: appliesTo } }).then((r) => setDesignations(r.data)).catch(() => {});
  }, [appliesTo, open]);
  return { departments, allDepartments, designations };
}
