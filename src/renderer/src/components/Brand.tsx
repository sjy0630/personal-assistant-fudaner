import { BRAND_NAME } from '../../../shared/brand';
import icon from '../../../../resources/icon.png';

export function Brand() {
  return <span className="brand-lockup"><img src={icon} alt="" width={30} height={30} /><span>{BRAND_NAME}</span></span>;
}
