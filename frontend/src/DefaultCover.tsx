// The default room cover: a maroon square with a record outline and a red dot
export default function DefaultCover() {
  return (
    <svg className="default-cover" viewBox="0 0 200 200" aria-hidden="true">
      <rect width="200" height="200" fill="#3e1828" />
      <circle cx="100" cy="100" r="60" fill="none" stroke="#fff" strokeWidth="2.5" />
      <circle cx="100" cy="100" r="10" fill="#d0472d" />
    </svg>
  )
}
