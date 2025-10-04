import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';

const Index = () => {
  const { user, loading } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!loading) {
      if (user) {
        navigate('/tickets');
      } else {
        navigate('/auth');
      }
    }
  }, [user, loading, navigate]);

  return null;
};

export default Index;
