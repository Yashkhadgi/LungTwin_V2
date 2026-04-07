export default function DoseConfigurator({ treatment, params, onChange }) {
  if (!treatment) return null

  const update = (key, val) => onChange({ ...params, [key]: val })

  const SliderRow = ({ label, keyName, min, max, step = 1, unit = '' }) => (
    <div className="slider-group">
      <div className="slider-label">
        <span>{label}</span>
        <span className="val">{params[keyName]} {unit}</span>
      </div>
      <input
        type="range" min={min} max={max} step={step}
        value={params[keyName] ?? min}
        onChange={e => update(keyName, parseFloat(e.target.value))}
      />
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 2 }}>
        <span style={{ fontFamily: 'var(--font-data)', fontSize: 10, color: 'var(--text-dim)' }}>{min}</span>
        <span style={{ fontFamily: 'var(--font-data)', fontSize: 10, color: 'var(--text-dim)' }}>{max}</span>
      </div>
    </div>
  )

  const SelectRow = ({ label, keyName, options }) => (
    <div className="slider-group">
      <div className="slider-label" style={{ marginBottom: 6 }}>
        <span>{label}</span>
      </div>
      <select value={params[keyName] ?? options[0]} onChange={e => update(keyName, e.target.value)}>
        {options.map(o => <option key={o} value={o}>{o}</option>)}
      </select>
    </div>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      {treatment === 'radiation' && <>
        <SliderRow label="Dose"      keyName="dose_gy"        min={45} max={74}  unit="Gy" />
        <SliderRow label="Fractions" keyName="fractions"      min={15} max={35}  unit="fx" />
        <SliderRow label="Duration"  keyName="duration_weeks" min={3}  max={7} step={0.5} unit="wks" />
      </>}

      {treatment === 'chemo' && <>
        <SelectRow label="Drug"     keyName="drug"      options={['carboplatin', 'cisplatin']} />
        <SliderRow label="Dose"     keyName="dose_mgm2" min={50} max={100} unit="mg/m²" />
        <SliderRow label="Cycles"   keyName="cycles"    min={2}  max={6}   unit="cycles" />
      </>}

      {treatment === 'immunotherapy' && <>
        <SelectRow label="Agent"     keyName="agent"     options={['pembrolizumab', 'nivolumab']} />
        <SelectRow label="Frequency" keyName="frequency" options={['every_3_weeks', 'every_6_weeks']} />
      </>}

      {treatment === 'combined' && <>
        <SliderRow label="RT Dose"       keyName="dose_gy"        min={45} max={66}  unit="Gy" />
        <SliderRow label="Fractions"     keyName="fractions"      min={15} max={33}  unit="fx" />
        <SliderRow label="Duration"      keyName="duration_weeks" min={3}  max={7} step={0.5} unit="wks" />
        <SelectRow label="Chemo Drug"    keyName="drug"           options={['carboplatin', 'cisplatin']} />
        <SliderRow label="Chemo Dose"    keyName="dose_mgm2"      min={40} max={80}  unit="mg/m²" />
        <SliderRow label="Chemo Cycles"  keyName="cycles"         min={2}  max={4}   unit="cycles" />
      </>}

      {treatment === 'surgery' && <>
        <SelectRow label="Procedure" keyName="procedure" options={['lobectomy', 'pneumonectomy']} />
      </>}
    </div>
  )
}
