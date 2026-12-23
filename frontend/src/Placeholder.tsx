function Placeholder({ title, text }: { title: string; text: string }) {
  return (
    <div className="placeholder card">
      <h2 className="section-title">{title}</h2>
      <p className="muted">{text}</p>
      <span className="role-chip">В разработке</span>
    </div>
  )
}

export default Placeholder
